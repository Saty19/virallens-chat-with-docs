import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().default(4000),
  DATA_DIR: z.string().default(path.join(repoRoot, "data")),
  DATABASE_PATH: z.string().optional(),
  MAX_UPLOAD_MB: z.coerce.number().default(25),

  // Embeddings: "local" runs a small model in-process (no key needed).
  // "openai" uses any OpenAI-compatible /embeddings endpoint. "hash" is for tests only.
  EMBEDDING_PROVIDER: z.enum(["local", "openai", "hash"]).default("local"),
  LOCAL_EMBEDDING_MODEL: z.string().default("Xenova/all-MiniLM-L6-v2"),
  OPENAI_EMBEDDING_MODEL: z.string().default("text-embedding-3-small"),

  // Chat model. "auto" picks the first provider with a key; "none" = extractive mode.
  LLM_PROVIDER: z.enum(["auto", "openai", "anthropic", "gemini", "none"]).default("auto"),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.string().default("https://api.openai.com/v1"),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),
  // Tried in order when the primary model is rate-limited, empty, or down. Used for OpenRouter free models.
  OPENAI_FALLBACK_MODELS: z.string().default(""),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default("claude-3-5-haiku-latest"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-3.5-flash"),
  // Comma-separated free Flash/Lite models tried if the primary is gone, rate-limited, or errors.
  GEMINI_FALLBACK_MODELS: z
    .string()
    .default(
      "gemini-3.5-flash-lite,gemini-flash-lite-latest,gemini-3.1-flash-lite",
    ),
  // Optional. 0 turns reasoning off (faster, enough for grounded Q&A) on models that allow it;
  // some models reject 0, so it is only sent when set.
  GEMINI_THINKING_BUDGET: z.coerce.number().optional(),

  // Retrieval
  // Cross-encoder reranker (local, no key). "none" falls back to the cosine-similarity gate.
  RERANKER: z.enum(["local", "none"]).default("local"),
  LOCAL_RERANKER_MODEL: z.string().default("Xenova/ms-marco-MiniLM-L-6-v2"),
  // Reranker logit below which the best passage does not count as evidence (unrelated text scores ~ -11).
  RERANK_MIN_SCORE: z.coerce.number().default(-5),
  TOP_K: z.coerce.number().default(6),
  // Without a reranker: minimum cosine similarity for a passage to count as evidence (all-MiniLM-L6-v2).
  MIN_SIMILARITY: z.coerce.number().default(0.3),
});

const raw = schema.parse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== "")));

export const config = {
  ...raw,
  DATABASE_PATH: raw.DATABASE_PATH ?? path.join(raw.DATA_DIR, "app.db"),
  isProd: raw.NODE_ENV === "production",
  isTest: raw.NODE_ENV === "test",
};

export type Config = typeof config;
