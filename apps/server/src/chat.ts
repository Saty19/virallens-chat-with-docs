import { extractiveAnswer, generateAnswer, NOT_FOUND_TEXT, type Answer } from "./ai/answer.js";
import { focusPassage } from "./ai/focus.js";
import type { ChatMessage } from "./ai/llm.js";
import type { AppContext } from "./context.js";
import { tx } from "./db.js";
import { notFound } from "./lib/errors.js";
import { newId } from "./lib/ids.js";
import { retrieve } from "./retrieval.js";

export function listConversations(ctx: AppContext, userId: string) {
  return ctx.db
    .prepare(`SELECT id, title, updated_at AS updatedAt FROM conversations WHERE user_id = ? ORDER BY updated_at DESC`)
    .all(userId);
}

function ownedConversation(ctx: AppContext, userId: string, id: string) {
  const c = ctx.db.prepare(`SELECT id FROM conversations WHERE id = ? AND user_id = ?`).get(id, userId);
  if (!c) throw notFound("Conversation not found");
}

export function getMessages(ctx: AppContext, userId: string, conversationId: string) {
  ownedConversation(ctx, userId, conversationId);
  const current = new Set(
    (ctx.db.prepare(`SELECT current_version_id AS v FROM documents WHERE user_id = ?`).all(userId) as { v: string }[]).map((r) => r.v),
  );
  return (
    ctx.db
      .prepare(`SELECT id, role, content, citations, status, created_at AS createdAt FROM messages WHERE conversation_id = ? ORDER BY created_at, rowid`)
      .all(conversationId) as any[]
  ).map((m) => ({
    ...m,
    // Flag citations that point at a version that has since been replaced.
    citations: JSON.parse(m.citations).map((c: any) => ({ ...c, outdated: !current.has(c.versionId) })),
  }));
}

export function deleteConversation(ctx: AppContext, userId: string, id: string) {
  ownedConversation(ctx, userId, id);
  ctx.db.prepare(`DELETE FROM conversations WHERE id = ? AND user_id = ?`).run(id, userId);
}

/** Progress events for the UI: what the app is doing right now. */
export type Stage = { stage: "searching" } | { stage: "reading"; passages: number; documents: number } | { stage: "writing" };

export async function ask(
  ctx: AppContext,
  userId: string,
  input: { question: string; conversationId?: string; documentIds?: string[] },
  onStage: (s: Stage) => void = () => {},
) {
  const question = input.question.trim();
  let conversationId = input.conversationId;
  if (conversationId) ownedConversation(ctx, userId, conversationId);
  else {
    conversationId = newId();
    ctx.db
      .prepare(`INSERT INTO conversations (id, user_id, title) VALUES (?, ?, ?)`)
      .run(conversationId, userId, question.length > 60 ? `${question.slice(0, 57)}…` : question);
  }

  // Recent turns let follow-ups ("and for contractors?") make sense to the model.
  const history = (
    ctx.db
      .prepare(`SELECT role, content, status FROM messages WHERE conversation_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 6`)
      .all(conversationId) as { role: "user" | "assistant"; content: string; status: string }[]
  )
    .reverse()
    .filter((m) => m.status !== "removed")
    .map(({ role, content }): ChatMessage => ({ role, content }));
  const lastUserTurn = [...history].reverse().find((m) => m.role === "user")?.content;
  const isFollowUp = question.split(/\s+/).length <= 6 && lastUserTurn;

  const reportReading = (passages: { documentId: string }[]) =>
    onStage({ stage: "reading", passages: passages.length, documents: new Set(passages.map((p) => p.documentId)).size });

  let answer: Answer;
  // Every document whose text reached the model, cited or not. Deleting any of them must scrub this answer.
  let contextDocs: string[] = [];
  try {
    onStage({ stage: "searching" });
    let { passages, confident } = await retrieve(ctx, userId, question, { documentIds: input.documentIds });
    if (isFollowUp && !confident) {
      // Short follow-ups lack context on their own; retry with the previous question attached.
      ({ passages, confident } = await retrieve(ctx, userId, `${lastUserTurn}\n${question}`, { documentIds: input.documentIds }));
    }
    if (passages.length === 0 || !confident) {
      // Not enough evidence: refuse without calling the model at all.
      answer = { content: NOT_FOUND_TEXT, citations: [], status: "not_found" };
    } else if (!ctx.llm) {
      reportReading(passages);
      // Only quote passages that clear the evidence bar on their own.
      const strong = ctx.reranker ? passages.filter((p) => p.score >= ctx.reranker!.minScore) : passages;
      // Overlapping chunks often yield the same excerpt; show each quote once.
      const top: typeof strong = [];
      const excerpts: string[] = [];
      const shown = new Set<string>();
      for (const p of strong) {
        if (top.length === 3) break;
        const excerpt = await focusPassage(ctx.reranker, question, p.content);
        const lines = excerpt.split("\n").filter((l) => l !== "…" && l.trim());
        if (lines.filter((l) => shown.has(l)).length * 2 >= lines.length) continue;
        lines.forEach((l) => shown.add(l));
        top.push(p);
        excerpts.push(excerpt);
      }
      answer = extractiveAnswer(top, excerpts);
      contextDocs = answer.citations.map((c) => c.documentId);
    } else {
      reportReading(passages);
      contextDocs = passages.map((p) => p.documentId);
      onStage({ stage: "writing" });
      answer = await generateAnswer(ctx.llm, question, history, passages);
    }
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("answer failed:", detail);
    const limited = detail.includes("(429)");
    answer = {
      content: limited
        ? "The AI provider is rate-limiting requests right now. Please wait a few seconds and ask again."
        : "Something went wrong while answering. Please try again.",
      citations: [],
      status: "error",
    };
  }

  const userMsgId = newId();
  const asstMsgId = newId();
  tx(ctx.db, () => {
    const insert = ctx.db.prepare(
      `INSERT INTO messages (id, conversation_id, user_id, role, content, citations, status) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    insert.run(userMsgId, conversationId, userId, "user", question, "[]", "ok");
    insert.run(asstMsgId, conversationId, userId, "assistant", answer.content, JSON.stringify(answer.citations), answer.status);
    const src = ctx.db.prepare(`INSERT OR IGNORE INTO message_sources (message_id, document_id) VALUES (?, ?)`);
    for (const d of new Set([...contextDocs, ...answer.citations.map((c) => c.documentId)])) src.run(asstMsgId, d);
    ctx.db.prepare(`UPDATE conversations SET updated_at = datetime('now') WHERE id = ?`).run(conversationId);
  });

  return {
    conversationId,
    message: { id: asstMsgId, role: "assistant", content: answer.content, status: answer.status, citations: answer.citations.map((c) => ({ ...c, outdated: false })) },
  };
}
