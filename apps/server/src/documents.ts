import { toBlob } from "./ai/embeddings.js";
import type { AppContext } from "./context.js";
import { checkpoint, tx } from "./db.js";
import { chunkPages } from "./ingest/chunk.js";
import { extensionOf, extractText, SUPPORTED_TYPES } from "./ingest/extract.js";
import { linearizeTables } from "./ingest/linearize.js";
import { scanForInstructions } from "./ingest/scan.js";
import { badRequest, HttpError, notFound } from "./lib/errors.js";
import { newId, sha256 } from "./lib/ids.js";

export interface UploadedFile {
  originalname: string;
  buffer: Buffer;
  size: number;
}

export interface DocumentView {
  id: string;
  name: string;
  version: number;
  /** Version currently used for answers (may lag `version` while a new upload processes or if it failed). */
  activeVersion: number | null;
  versionId: string;
  status: string;
  error: string | null;
  filename: string;
  sizeBytes: number;
  pageCount: number | null;
  chunkCount: number | null;
  warnings: string[];
  /** While processing: what is happening ("reading", "indexing", "finishing") and 0..1 progress. */
  stage: string | null;
  progress: number;
  updatedAt: string;
}

const MAX_CHUNKS = 5000;

export function listDocuments(ctx: AppContext, userId: string): DocumentView[] {
  // Show the newest version of each document: the current one, or one still processing.
  const rows = ctx.db
    .prepare(
      `SELECT d.id, d.name, d.updated_at, v.id AS version_id, v.version, v.status, v.error, v.filename,
              v.size_bytes, v.page_count, v.chunk_count, v.warnings, v.stage, v.progress,
              (SELECT version FROM document_versions WHERE id = d.current_version_id) AS active_version
         FROM documents d
         JOIN document_versions v ON v.document_id = d.id
        WHERE d.user_id = ?
          AND v.version = (SELECT MAX(version) FROM document_versions WHERE document_id = d.id)
        ORDER BY d.updated_at DESC`,
    )
    .all(userId) as any[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    version: r.version,
    activeVersion: r.active_version ?? null,
    versionId: r.version_id,
    status: r.status,
    error: r.error,
    filename: r.filename,
    sizeBytes: r.size_bytes,
    pageCount: r.page_count,
    chunkCount: r.chunk_count,
    warnings: JSON.parse(r.warnings),
    stage: r.stage ?? null,
    progress: r.progress ?? 0,
    updatedAt: r.updated_at,
  }));
}

function getOwnedDocument(ctx: AppContext, userId: string, documentId: string) {
  const doc = ctx.db.prepare(`SELECT * FROM documents WHERE id = ? AND user_id = ?`).get(documentId, userId) as
    | { id: string; name: string; current_version_id: string | null }
    | undefined;
  if (!doc) throw notFound("Document not found"); // same answer whether it doesn't exist or isn't yours
  return doc;
}

function validateFile(file: UploadedFile | undefined): asserts file is UploadedFile {
  if (!file) throw badRequest("No file uploaded");
  if (!SUPPORTED_TYPES[extensionOf(file.originalname)]) {
    throw badRequest(`Unsupported file type. Supported: ${Object.keys(SUPPORTED_TYPES).join(", ")}`);
  }
  if (file.size === 0) throw badRequest("The file is empty");
}

/** Upload a brand-new document. Processing continues in the background. */
export function createDocument(ctx: AppContext, userId: string, file: UploadedFile | undefined) {
  validateFile(file);
  const docId = newId();
  const versionId = newId();
  tx(ctx.db, () => {
    ctx.db.prepare(`INSERT INTO documents (id, user_id, name) VALUES (?, ?, ?)`).run(docId, userId, displayName(file.originalname));
    insertVersion(ctx, userId, docId, versionId, 1, file);
  });
  const done = ingest(ctx, userId, docId, versionId, file);
  return { documentId: docId, versionId, done };
}

/**
 * Upload a newer version of an existing document. The old version keeps answering
 * until the new one is fully indexed, then is swapped out and its content deleted
 * in one transaction, so there is never a moment where both (or neither) are searchable.
 */
export function addVersion(ctx: AppContext, userId: string, documentId: string, file: UploadedFile | undefined) {
  validateFile(file);
  getOwnedDocument(ctx, userId, documentId);
  const latest = ctx.db
    .prepare(`SELECT version, sha256, status FROM document_versions WHERE document_id = ? ORDER BY version DESC LIMIT 1`)
    .get(documentId) as { version: number; sha256: string; status: string };
  if (latest.status === "processing") throw new HttpError(409, "A version of this document is still processing");
  if (latest.sha256 === sha256(file.buffer) && latest.status === "ready") {
    throw new HttpError(409, "This file is identical to the current version");
  }
  const versionId = newId();
  insertVersion(ctx, userId, documentId, versionId, latest.version + 1, file);
  const done = ingest(ctx, userId, documentId, versionId, file);
  return { documentId, versionId, done };
}

function insertVersion(ctx: AppContext, userId: string, docId: string, versionId: string, version: number, file: UploadedFile) {
  ctx.db
    .prepare(
      `INSERT INTO document_versions (id, document_id, user_id, version, filename, mime_type, size_bytes, sha256, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'processing')`,
    )
    .run(versionId, docId, userId, version, file.originalname, SUPPORTED_TYPES[extensionOf(file.originalname)], file.size, sha256(file.buffer));
}

const displayName = (filename: string) => filename.replace(/\.[^.]+$/, "").slice(0, 200) || filename;

// One ingestion at a time keeps CPU-bound local embedding from starving request handling.
let queue: Promise<unknown> = Promise.resolve();

function ingest(ctx: AppContext, userId: string, docId: string, versionId: string, file: UploadedFile): Promise<void> {
  const setStage = (stage: string, progress: number) =>
    ctx.db.prepare(`UPDATE document_versions SET stage = ?, progress = ? WHERE id = ?`).run(stage, progress, versionId);
  const run = async () => {
    try {
      setStage("reading", 0.05);
      const pages = await extractText(file.buffer, file.originalname);
      const fullText = pages.map((p) => p.text).join("\n");
      if (fullText.replace(/\s/g, "").length < 20) {
        throw new Error("No readable text found. Scanned/image-only PDFs need OCR, which this version does not do.");
      }
      const chunks = chunkPages(pages);
      if (chunks.length > MAX_CHUNKS) throw new Error(`Document is too large (${chunks.length} chunks, limit ${MAX_CHUNKS})`);

      const name = (ctx.db.prepare(`SELECT name FROM documents WHERE id = ?`).get(docId) as { name: string } | undefined)?.name;
      if (!name) return; // deleted while queued
      // Prefix the title and page so a chunk like "Notice period | 30 days" still knows what it belongs to.
      const texts = chunks.map((c) => `${name}${c.page ? ` (page ${c.page})` : ""}\n${linearizeTables(c.content)}`);
      const vectors: Float32Array[] = [];
      const BATCH = 32;
      for (let i = 0; i < texts.length; i += BATCH) {
        setStage("indexing", 0.15 + 0.8 * (i / texts.length));
        vectors.push(...(await ctx.embedder.embed(texts.slice(i, i + BATCH), "document")));
      }
      setStage("finishing", 0.97);
      const warnings = scanForInstructions(fullText);
      const pageCount = pages[0]?.page === null ? null : pages.length;

      tx(ctx.db, () => {
        // The document may have been deleted while we were embedding.
        const still = ctx.db.prepare(`SELECT 1 FROM document_versions WHERE id = ?`).get(versionId);
        if (!still) return;
        const insert = ctx.db.prepare(
          `INSERT INTO chunks (id, user_id, document_id, version_id, ord, page, content, embedding, embedding_model)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        chunks.forEach((c, i) => insert.run(newId(), userId, docId, versionId, i, c.page, c.content, toBlob(vectors[i]), ctx.embedder.id));

        // Swap: the new version becomes current, older versions' content is deleted.
        ctx.db.prepare(`DELETE FROM chunks WHERE document_id = ? AND version_id != ?`).run(docId, versionId);
        ctx.db
          .prepare(`UPDATE document_versions SET status = 'superseded' WHERE document_id = ? AND id != ? AND status = 'ready'`)
          .run(docId, versionId);
        ctx.db
          .prepare(`UPDATE document_versions SET status = 'ready', stage = NULL, progress = 1, page_count = ?, chunk_count = ?, warnings = ? WHERE id = ?`)
          .run(pageCount, chunks.length, JSON.stringify(warnings), versionId);
        ctx.db
          .prepare(`UPDATE documents SET current_version_id = ?, updated_at = datetime('now') WHERE id = ?`)
          .run(versionId, docId);
      });
      checkpoint(ctx.db);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      ctx.db.prepare(`UPDATE document_versions SET status = 'failed', error = ? WHERE id = ?`).run(message.slice(0, 500), versionId);
    }
  };
  const p = queue.then(run, run);
  queue = p;
  return p;
}

/**
 * Hard delete: the document, every version, every chunk and its vector and full-text
 * entries, and every saved answer that quoted it. secure_delete overwrites the freed pages
 * and the WAL checkpoint flushes them, so the text is not recoverable from the DB file.
 */
export function deleteDocument(ctx: AppContext, userId: string, documentId: string) {
  getOwnedDocument(ctx, userId, documentId);
  tx(ctx.db, () => {
    const affected = ctx.db
      .prepare(
        `SELECT m.id FROM messages m JOIN message_sources s ON s.message_id = m.id
          WHERE s.document_id = ? AND m.user_id = ?`,
      )
      .all(documentId, userId) as { id: string }[];
    const scrub = ctx.db.prepare(
      `UPDATE messages SET content = 'This answer was removed because a document it was based on was deleted.',
              citations = '[]', status = 'removed' WHERE id = ?`,
    );
    for (const m of affected) scrub.run(m.id);
    ctx.db.prepare(`DELETE FROM message_sources WHERE document_id = ?`).run(documentId);
    ctx.db.prepare(`DELETE FROM chunks WHERE document_id = ?`).run(documentId);
    ctx.db.prepare(`DELETE FROM documents WHERE id = ? AND user_id = ?`).run(documentId, userId);
  });
  checkpoint(ctx.db);
}

export function renameDocument(ctx: AppContext, userId: string, documentId: string, name: string) {
  getOwnedDocument(ctx, userId, documentId);
  ctx.db.prepare(`UPDATE documents SET name = ? WHERE id = ? AND user_id = ?`).run(name.slice(0, 200), documentId, userId);
}
