import { cosine, fromBlob } from "./ai/embeddings.js";
import type { AppContext } from "./context.js";
import { config } from "./config.js";
import { linearizeTables } from "./ingest/linearize.js";

export interface Passage {
  chunkId: string;
  documentId: string;
  documentName: string;
  versionId: string;
  version: number;
  page: number | null;
  content: string;
  similarity: number;
  score: number;
}

const STOPWORDS = new Set(
  "a an and are as at be by can do does for from has have how i in is it its me my of on or our so that the their them there these this to was we what when where which who why will with you your".split(" "),
);

/** Turn a question into a safe FTS5 query: quoted terms OR'd together. */
export function ftsQuery(q: string): string | null {
  const terms = [...new Set((q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((t) => t.length > 1 && !STOPWORDS.has(t)))];
  return terms.length ? terms.map((t) => `"${t}"`).join(" OR ") : null;
}

/**
 * Hybrid retrieval over the caller's own, current-version chunks only.
 *
 * Isolation and freshness are enforced in SQL, not by filtering results afterwards:
 * every candidate is joined through documents.user_id = caller and
 * chunks.version_id = documents.current_version_id.
 *
 * Dense (cosine) and keyword (BM25) rankings are merged with reciprocal-rank fusion:
 * embeddings catch paraphrases, BM25 catches exact clause numbers, names and figures.
 */
export async function retrieve(
  ctx: AppContext,
  userId: string,
  question: string,
  opts: { documentIds?: string[]; topK?: number } = {},
): Promise<{ passages: Passage[]; confident: boolean }> {
  const topK = opts.topK ?? config.TOP_K;
  const docFilter = opts.documentIds?.length ? `AND d.id IN (${opts.documentIds.map(() => "?").join(",")})` : "";
  const docArgs = opts.documentIds ?? [];

  const rows = ctx.db
    .prepare(
      `SELECT c.rowid, c.id, c.document_id, c.version_id, c.page, c.content, c.embedding, d.name, v.version
         FROM chunks c
         JOIN documents d ON d.id = c.document_id AND d.current_version_id = c.version_id
         JOIN document_versions v ON v.id = c.version_id
        WHERE c.user_id = ? AND d.user_id = ? AND c.embedding_model = ? ${docFilter}`,
    )
    .all(userId, userId, ctx.embedder.id, ...docArgs) as any[];
  if (rows.length === 0) return { passages: [], confident: false };

  const [qv] = await ctx.embedder.embed([question], "query");
  const byRowid = new Map<number, any>();
  const dense = rows
    .map((r) => {
      const sim = cosine(qv, fromBlob(r.embedding));
      byRowid.set(r.rowid, { ...r, sim });
      return { rowid: r.rowid as number, sim };
    })
    .sort((a, b) => b.sim - a.sim)
    .slice(0, 40);

  let keyword: number[] = [];
  const fq = ftsQuery(question);
  if (fq) {
    keyword = (
      ctx.db
        .prepare(
          `SELECT f.rowid FROM chunks_fts f
             JOIN chunks c ON c.rowid = f.rowid
             JOIN documents d ON d.id = c.document_id AND d.current_version_id = c.version_id
            WHERE chunks_fts MATCH ? AND c.user_id = ? AND c.embedding_model = ? ${docFilter}
            ORDER BY bm25(chunks_fts) LIMIT 40`,
        )
        .all(fq, userId, ctx.embedder.id, ...docArgs) as { rowid: number }[]
    ).map((r) => r.rowid);
  }

  const K = 60;
  const fused = new Map<number, number>();
  dense.forEach((d, i) => fused.set(d.rowid, (fused.get(d.rowid) ?? 0) + 1 / (K + i + 1)));
  keyword.forEach((rowid, i) => fused.set(rowid, (fused.get(rowid) ?? 0) + 1 / (K + i + 1)));

  const fusedOrder = [...fused.entries()].sort((a, b) => b[1] - a[1]);
  const toPassage = (rowid: number, score: number): Passage => {
    const r = byRowid.get(rowid)!;
    return {
      chunkId: r.id,
      documentId: r.document_id,
      documentName: r.name,
      versionId: r.version_id,
      version: r.version,
      page: r.page,
      content: r.content,
      similarity: r.sim,
      score,
    };
  };

  if (ctx.reranker) {
    // Rerank the top fused candidates with the cross-encoder and gate on its score.
    const candidates = fusedOrder.slice(0, 24).map(([rowid]) => toPassage(rowid, 0));
    const scores = await ctx.reranker.score(
      question,
      candidates.map((p) => `${p.documentName}${p.page ? ` (page ${p.page})` : ""}\n${linearizeTables(p.content)}`),
    );
    candidates.forEach((p, i) => (p.score = scores[i]));
    const keep = ctx.reranker.minScore - 3; // weaker passages may still add context next to a strong one
    const passages = candidates
      .filter((p) => p.score >= keep)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
    return { passages, confident: (passages[0]?.score ?? -Infinity) >= ctx.reranker.minScore };
  }

  // No reranker: keyword hits still need some semantic support. A chunk that merely shares the
  // word "policy" with the question is not evidence. Floor is deliberately looser than the gate.
  const floor = config.MIN_SIMILARITY * 0.66;
  const passages = fusedOrder
    .filter(([rowid]) => byRowid.get(rowid)!.sim >= floor)
    .slice(0, topK)
    .map(([rowid, score]) => toPassage(rowid, score));
  return { passages, confident: (dense[0]?.sim ?? 0) >= config.MIN_SIMILARITY };
}
