import { createEmbedder } from "./ai/embeddings.js";
import { createLLM } from "./ai/llm.js";
import { createReranker } from "./ai/reranker.js";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { openDb } from "./db.js";

const ctx = { db: openDb(config.DATABASE_PATH), embedder: createEmbedder(), llm: createLLM(), reranker: createReranker() };

// Versions left "processing" by a crash/restart will never finish; surface them as failed.
ctx.db
  .prepare(`UPDATE document_versions SET status = 'failed', error = 'Processing was interrupted. Please upload again.' WHERE status = 'processing'`)
  .run();

createApp(ctx).listen(config.PORT, () => {
  console.log(`API listening on http://localhost:${config.PORT}`);
  console.log(`Embeddings: ${ctx.embedder.id} | Reranker: ${ctx.reranker?.id ?? "none"} | LLM: ${ctx.llm?.id ?? "none (extractive mode: answers are verbatim quotes)"}`);
});
