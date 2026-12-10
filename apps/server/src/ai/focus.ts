import { linearizeTables } from "../ingest/linearize.js";
import type { Reranker } from "./reranker.js";

const isRow = (l: string) => l.includes(" | ");

/**
 * For quote-only answers: cut a passage down to the lines that actually answer the question
 * (best line plus a line of context, or the table header plus the matching row), instead of
 * showing the first few lines of a long chunk.
 */
export async function focusPassage(reranker: Reranker | null, question: string, content: string): Promise<string> {
  const lines = content.split("\n");
  if (content.length <= 400) return content;
  const searchable = linearizeTables(content).split("\n"); // aligned 1:1 with `lines`
  const idx = lines.map((l, i) => i).filter((i) => lines[i].trim() !== "");

  let scores: number[];
  if (reranker) scores = await reranker.score(question, idx.map((i) => searchable[i]));
  else {
    const terms = new Set(question.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
    scores = idx.map((i) => (searchable[i].toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((t) => terms.has(t)).length);
  }
  const best = idx[scores.indexOf(Math.max(...scores))];

  let start = Math.max(0, best - 1);
  let end = Math.min(lines.length - 1, best + 1);
  const picked: string[] = [];
  if (isRow(lines[best])) {
    // Keep the table header so the row is readable on its own.
    let h = best;
    while (h > 0 && isRow(lines[h - 1])) h--;
    if (h < start) picked.push(lines[h]);
    start = Math.max(start, h);
  }
  picked.push(...lines.slice(start, end + 1));
  return `${start > 0 ? "…\n" : ""}${picked.join("\n").trim()}${end < lines.length - 1 ? "\n…" : ""}`;
}
