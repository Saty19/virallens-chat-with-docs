const isRow = (l: string) => l.includes(" | ");

/**
 * Rewrites table rows as "Header: value" pairs for the embedding and reranking models only
 * (users still see the original rows). "Growth | 25 | 100 GB | ₹4,800" means little to a
 * text model; "Plan: Growth; Seats: 25; Storage: 100 GB; Monthly price: ₹4,800" does.
 * The first row of each run of table rows is taken as the header.
 */
export function linearizeTables(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  let header: string[] | null = null;
  for (const line of lines) {
    if (!isRow(line)) {
      header = null;
      out.push(line);
      continue;
    }
    const cells = line.split(" | ").map((c) => c.trim());
    if (!header) {
      header = cells;
      out.push(line);
      continue;
    }
    out.push(
      cells.length === header.length ? cells.map((c, i) => `${header![i]}: ${c}`).join("; ") : cells.join("; "),
    );
  }
  return out.join("\n");
}
