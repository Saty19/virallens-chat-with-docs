import path from "node:path";
import { config } from "../config.js";

/**
 * A cross-encoder reads the question and a passage together and scores how well the passage
 * answers it. It is far more precise than embedding similarity (which only compares two
 * independent summaries), and its scores are well separated: unrelated passages land around
 * -11, answering passages above 0. That separation is what the "not found" gate relies on.
 */
export interface Reranker {
  id: string;
  /** Threshold below which the best passage is not considered evidence. */
  minScore: number;
  score(query: string, passages: string[]): Promise<number[]>;
}

function localReranker(): Reranker {
  type Loaded = { tok: any; model: any };
  let loading: Promise<Loaded> | null = null;
  const load = async (): Promise<Loaded> => {
    const t = await import("@huggingface/transformers");
    t.env.cacheDir = path.join(config.DATA_DIR, "models");
    const [tok, model] = await Promise.all([
      t.AutoTokenizer.from_pretrained(config.LOCAL_RERANKER_MODEL),
      t.AutoModelForSequenceClassification.from_pretrained(config.LOCAL_RERANKER_MODEL, { dtype: "fp32" }),
    ]);
    return { tok, model };
  };
  return {
    id: `local:${config.LOCAL_RERANKER_MODEL}`,
    minScore: config.RERANK_MIN_SCORE,
    async score(query, passages) {
      if (passages.length === 0) return [];
      loading ??= load();
      const { tok, model } = await loading;
      const inputs = await tok(new Array(passages.length).fill(query), { text_pair: passages, padding: true, truncation: true });
      const { logits } = await model(inputs);
      return (logits.tolist() as number[][]).map((r) => r[0]);
    },
  };
}

export function createReranker(): Reranker | null {
  return config.RERANKER === "local" ? localReranker() : null;
}
