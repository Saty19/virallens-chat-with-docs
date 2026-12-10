import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type DB = DatabaseSync;

const MIGRATIONS = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX sessions_user ON sessions(user_id);

  -- A document is the stable thing the user sees ("Leave policy").
  -- It points at exactly one current version; only that version's chunks are searchable.
  CREATE TABLE documents (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    current_version_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX documents_user ON documents(user_id);

  CREATE TABLE document_versions (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('processing','ready','failed','superseded')),
    error TEXT,
    page_count INTEGER,
    chunk_count INTEGER,
    warnings TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX versions_doc ON document_versions(document_id);

  CREATE TABLE chunks (
    rowid INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version_id TEXT NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    ord INTEGER NOT NULL,
    page INTEGER,
    content TEXT NOT NULL,
    embedding BLOB NOT NULL,
    embedding_model TEXT NOT NULL
  );
  CREATE INDEX chunks_user_version ON chunks(user_id, version_id);

  -- Full-text index for exact terms, numbers and codes that embeddings blur.
  CREATE VIRTUAL TABLE chunks_fts USING fts5(content, tokenize = 'porter unicode61');
  -- Make FTS deletes physically remove terms from the index, not just tombstone them.
  INSERT INTO chunks_fts(chunks_fts, rank) VALUES ('secure-delete', 1);
  CREATE TRIGGER chunks_ai AFTER INSERT ON chunks BEGIN
    INSERT INTO chunks_fts(rowid, content) VALUES (new.rowid, new.content);
  END;
  CREATE TRIGGER chunks_ad AFTER DELETE ON chunks BEGIN
    DELETE FROM chunks_fts WHERE rowid = old.rowid;
  END;

  CREATE TABLE conversations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX conversations_user ON conversations(user_id);

  CREATE TABLE messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user','assistant')),
    content TEXT NOT NULL,
    citations TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'ok',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX messages_conv ON messages(conversation_id, created_at);

  -- Which documents each answer drew on, so deleting a document can scrub those answers.
  CREATE TABLE message_sources (
    message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    document_id TEXT NOT NULL,
    PRIMARY KEY (message_id, document_id)
  );
  CREATE INDEX message_sources_doc ON message_sources(document_id);
  `,
  // 2: ingestion progress, so the UI can show what's happening on long documents.
  `
  ALTER TABLE document_versions ADD COLUMN stage TEXT;
  ALTER TABLE document_versions ADD COLUMN progress REAL NOT NULL DEFAULT 0;
  `,
];

export function openDb(file: string): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA secure_delete = ON; -- overwrite deleted content on disk, not just unlink it
  `);
  migrate(db);
  return db;
}

function migrate(db: DB) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_version (v INTEGER NOT NULL)`);
  const row = db.prepare(`SELECT v FROM schema_version`).get() as { v: number } | undefined;
  let v = row?.v ?? 0;
  if (!row) db.prepare(`INSERT INTO schema_version (v) VALUES (0)`).run();
  for (; v < MIGRATIONS.length; v++) {
    tx(db, () => {
      db.exec(MIGRATIONS[v]);
      db.prepare(`UPDATE schema_version SET v = ?`).run(v + 1);
    });
  }
}

/** Run fn in a transaction (node:sqlite has no helper for this). */
export function tx<T>(db: DB, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/** Push deleted pages out of the WAL file so deleted content does not linger on disk. */
export function checkpoint(db: DB) {
  try {
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  } catch {
    /* in-memory DBs have no WAL */
  }
}
