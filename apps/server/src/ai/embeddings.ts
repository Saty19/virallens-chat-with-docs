import path from "node:path";
import { config } from "../config.js";

export interface Embedder {
  /** Identifies the vector space. Vectors from different models are never compared. */
  id: string;
  embed(texts: string[], kind: "document" | "query"): Promise<Float32Array[]>;
}

/** Runs all-MiniLM-L6-v2 (~23 MB, downloaded once) in-process. No API key, no data leaves the server. */
function localEmbedder(): Embedder {
  let pipe: Promise<(texts: string[], opts: object) => Promise<{ tolist(): number[][] }>> | null = null;
  const load = async () => {
    const t = await import("@huggingface/transformers");
    t.env.cacheDir = path.join(config.DATA_DIR, "models");
    return (await t.pipeline("feature-extraction", config.LOCAL_EMBEDDING_MODEL, { dtype: "fp32" })) as never;
  };
  return {
    id: `local:${config.LOCAL_EMBEDDING_MODEL}`,
    async embed(texts) {
      pipe ??= load();
      const extractor = await pipe;
      const out: Float32Array[] = [];
      for (let i = 0; i < texts.length; i += 16) {
        const res = await extractor(texts.slice(i, i + 16), { pooling: "mean", normalize: true });
        for (const v of res.tolist()) out.push(Float32Array.from(v));
      }
      return out;
    },
  };
}

/** Any OpenAI-compatible /embeddings endpoint (OpenAI, Azure-compatible proxies, Ollama, ...). */
function openaiEmbedder(): Embedder {
  if (!config.OPENAI_API_KEY) throw new Error("EMBEDDING_PROVIDER=openai needs OPENAI_API_KEY");
  return {
    id: `openai:${config.OPENAI_EMBEDDING_MODEL}`,
    async embed(texts) {
      const out: Float32Array[] = [];
      for (let i = 0; i < texts.length; i += 96) {
        const res = await fetch(`${config.OPENAI_BASE_URL}/embeddings`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${config.OPENAI_API_KEY}` },
          body: JSON.stringify({ model: config.OPENAI_EMBEDDING_MODEL, input: texts.slice(i, i + 96) }),
        });
        if (!res.ok) throw new Error(`Embedding request failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
        const json = (await res.json()) as { data: { embedding: number[] }[] };
        for (const d of json.data) out.push(normalize(Float32Array.from(d.embedding)));
      }
      return out;
    },
  };
}

/**
 * Deterministic bag-of-words hashing embedder. Tests only: fast and offline,
 * and similar wording gives similar vectors, which is all the tests need.
 */
export function hashEmbedder(dim = 256): Embedder {
  return {
    id: `hash:${dim}`,
    async embed(texts) {
      return texts.map((t) => {
        const v = new Float32Array(dim);
        for (const w of t.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
          let h = 2166136261;
          for (let i = 0; i < w.length; i++) h = Math.imul(h ^ w.charCodeAt(i), 16777619);
          v[Math.abs(h) % dim] += 1;
        }
        return normalize(v);
      });
    },
  };
}

function normalize(v: Float32Array) {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= n;
  return v;
}

export function cosine(a: Float32Array, b: Float32Array) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s; // vectors are unit-length
}

export function createEmbedder(): Embedder {
  switch (config.EMBEDDING_PROVIDER) {
    case "openai":
      return openaiEmbedder();
    case "hash":
      return hashEmbedder();
    default:
      return localEmbedder();
  }
}

export const toBlob = (v: Float32Array) => Buffer.from(v.buffer, v.byteOffset, v.byteLength);
export const fromBlob = (b: Uint8Array) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
