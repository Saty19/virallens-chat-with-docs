import type { ExtractedPage } from "./extract.js";

export interface Chunk {
  page: number | null;
  content: string;
}

export interface ChunkOptions {
  /** Target chunk size in characters (~4 chars per token). Kept under the local embedder's 256-token window. */
  maxChars: number;
  /** Characters of trailing context repeated at the start of the next chunk. */
  overlapChars: number;
}

const DEFAULTS: ChunkOptions = { maxChars: 600, overlapChars: 120 };

const isTableRow = (line: string) => (line.match(/ \| /g) ?? []).length >= 1 || /^\s*\|.*\|\s*$/.test(line);

/**
 * Line-aware chunking, per page so every chunk has one page to cite.
 * - Never splits inside a line, so a table row stays whole.
 * - When a table continues into the next chunk, its header row is repeated, so
 *   "Q3 | 4.2M" is still readable as "Quarter | Revenue" in isolation.
 * - Adds a little overlap between chunks for sentences that straddle a boundary.
 */
export function chunkPages(pages: ExtractedPage[], opts: Partial<ChunkOptions> = {}): Chunk[] {
  const o = { ...DEFAULTS, ...opts };
  const out: Chunk[] = [];
  for (const { page, text } of pages) {
    const lines = splitLongLines(normalize(text).split("\n"), o.maxChars);
    let buf: string[] = [];
    let size = 0;
    let tableHeader: string | null = null;
    let fresh = 0; // lines added since the last flush (excludes carried-over overlap)

    const flush = () => {
      const content = buf.join("\n").trim();
      if (content) out.push({ page, content });
      // Seed the next chunk with overlap (+ the active table header).
      const seed: string[] = [];
      let seedSize = 0;
      for (let i = buf.length - 1; i >= 0 && seedSize + buf[i].length <= o.overlapChars; i--) {
        seed.unshift(buf[i]);
        seedSize += buf[i].length + 1;
      }
      if (tableHeader && seed[0] !== tableHeader) seed.unshift(tableHeader);
      buf = seed;
      fresh = 0;
      size = seed.reduce((n, l) => n + l.length + 1, 0);
    };

    for (const line of lines) {
      const row = isTableRow(line);
      if (!row && line.trim() !== "") tableHeader = null; // the table (if any) ended before this line
      if (size + line.length + 1 > o.maxChars && buf.length > 0) flush();
      if (row && tableHeader === null) tableHeader = line;
      buf.push(line);
      if (line.trim()) fresh++;
      size += line.length + 1;
    }
    const content = buf.join("\n").trim();
    if (fresh > 0 && content) out.push({ page, content });
  }
  return out;
}

function normalize(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}

function splitLongLines(lines: string[], max: number): string[] {
  const out: string[] = [];
  for (const line of lines) {
    if (line.length <= max) {
      out.push(line);
      continue;
    }
    // Prefer sentence boundaries, then hard-split.
    const sentences = line.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [line];
    let cur = "";
    for (const s of sentences) {
      if (cur.length + s.length > max && cur) {
        out.push(cur.trim());
        cur = "";
      }
      if (s.length > max) {
        for (let i = 0; i < s.length; i += max) out.push(s.slice(i, i + max).trim());
      } else cur += s;
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out;
}
