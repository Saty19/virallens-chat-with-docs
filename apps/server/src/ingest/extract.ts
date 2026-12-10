import mammoth from "mammoth";
import { getDocumentProxy } from "unpdf";

/** Text of one page (or the whole file for formats without pages). */
export interface ExtractedPage {
  page: number | null;
  text: string;
}

export const SUPPORTED_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
};

export function extensionOf(filename: string) {
  const m = /\.[^.]+$/.exec(filename.toLowerCase());
  return m ? m[0] : "";
}

export async function extractText(buf: Buffer, filename: string): Promise<ExtractedPage[]> {
  const ext = extensionOf(filename);
  switch (ext) {
    case ".pdf":
      return extractPdf(buf);
    case ".docx":
      return [{ page: null, text: await extractDocx(buf) }];
    case ".txt":
    case ".md":
    case ".csv":
      return [{ page: null, text: buf.toString("utf8") }];
    default:
      throw new Error(`Unsupported file type "${ext || "unknown"}". Supported: ${Object.keys(SUPPORTED_TYPES).join(", ")}`);
  }
}

interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

/**
 * PDF text extraction that keeps table structure.
 * pdf.js gives positioned text fragments. Naively joining them scrambles tables, so we
 * rebuild lines by y-position, order fragments by x, and mark wide horizontal gaps
 * (column boundaries) with " | ". A table row then reads "Plan | Price | Seats".
 */
async function extractPdf(buf: Buffer): Promise<ExtractedPage[]> {
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const pages: ExtractedPage[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const items = (content.items as unknown as PdfTextItem[]).filter((i) => typeof i.str === "string" && i.str.trim() !== "");
    pages.push({ page: p, text: layoutLines(items).join("\n") });
  }
  await (pdf as unknown as { destroy?: () => Promise<void> }).destroy?.();
  return pages;
}

export function layoutLines(items: PdfTextItem[]): string[] {
  const rows: { y: number; size: number; items: PdfTextItem[] }[] = [];
  for (const it of items) {
    const y = it.transform[5];
    const size = Math.abs(it.transform[3]) || it.height || 10;
    // Fragments within ~half a line height of each other share a line.
    const row = rows.find((r) => Math.abs(r.y - y) <= Math.max(2, Math.min(r.size, size) * 0.5));
    if (row) row.items.push(it);
    else rows.push({ y, size, items: [it] });
  }
  rows.sort((a, b) => b.y - a.y); // PDF y grows upwards
  return rows.map((row) => {
    row.items.sort((a, b) => a.transform[4] - b.transform[4]);
    let line = "";
    let prevEnd: number | null = null;
    for (const it of row.items) {
      const x = it.transform[4];
      if (prevEnd !== null) {
        const gap = x - prevEnd;
        // pdf.js already merges a run of words into one fragment, so a gap between fragments on
        // the same line is a layout break. Anything wider than ~2 spaces is treated as a column.
        if (gap > row.size * 0.4) line += " | ";
        else if (gap > row.size * 0.15 && !line.endsWith(" ") && !it.str.startsWith(" ")) line += " ";
      }
      line += it.str;
      prevEnd = x + it.width;
    }
    return line.replace(/\s+/g, " ").trim();
  });
}

/** DOCX via HTML so tables survive as "a | b | c" rows instead of a word soup. */
async function extractDocx(buf: Buffer): Promise<string> {
  const { value: html } = await mammoth.convertToHtml({ buffer: buf });
  return htmlToText(html);
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      // mammoth wraps cell text in <p>; flatten each cell to one line so a row stays one line.
      .replace(/<(td|th)([^>]*)>([\s\S]*?)<\/\1>/gi, (_m, tag: string, attrs: string, inner: string) =>
        `<${tag}${attrs}>${inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}</${tag}>`,
      )
      .replace(/<\/(td|th)>\s*<(td|th)[^>]*>/gi, " | ")
      .replace(/<\/tr>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|h[1-6]|li|table|div)>/gi, "\n")
      .replace(/<li[^>]*>/gi, "- ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function decodeEntities(s: string) {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}
