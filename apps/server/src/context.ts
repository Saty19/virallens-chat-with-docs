import type { Embedder } from "./ai/embeddings.js";
import type { LLM } from "./ai/llm.js";
import type { Reranker } from "./ai/reranker.js";
import type { DB } from "./db.js";

/** Everything a request handler needs. Built once in index.ts; tests build their own. */
export interface AppContext {
  db: DB;
  embedder: Embedder;
  llm: LLM | null;
  reranker: Reranker | null;
}
