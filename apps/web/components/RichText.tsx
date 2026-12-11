"use client";

/**
 * A tiny, safe Markdown subset for model answers: paragraphs, bullet and numbered lists, tables,
 * "> " quotes, **bold**, and clickable [n] citation chips. It builds React elements only; it never
 * injects HTML, because answers are built from untrusted document text.
 */

type Cite = (n: number) => void;

function inline(text: string, onCite: Cite, active: number | null, key = "") {
  return text.split(/(\[\d+\]|\*\*[^*]+\*\*)/g).map((part, i) => {
    const k = `${key}-${i}`;
    const cite = /^\[(\d+)\]$/.exec(part);
    if (cite) {
      const n = Number(cite[1]);
      return (
        <button
          key={k}
          onClick={() => onCite(n)}
          aria-label={`Show source ${n}`}
          className={`ml-1 inline-flex h-[18px] min-w-[18px] translate-y-[-1px] items-center justify-center rounded-full px-1 align-middle text-[10px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
            active === n ? "bg-ink text-white" : "bg-[#ececec] text-[#5f6368] hover:bg-[#e0e0e0] hover:text-ink"
          }`}
        >
          {n}
        </button>
      );
    }
    if (/^\*\*[^*]+\*\*$/.test(part))
      return (
        <strong key={k} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    return <span key={k}>{part}</span>;
  });
}

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "quote"; lines: string[] }
  | { kind: "ul" | "ol"; items: string[] }
  | { kind: "table"; rows: string[][] };

const isTableLine = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isDivider = (l: string) => /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-*:?\s*\|?\s*$/.test(l);
const cells = (l: string) =>
  l
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());

function parse(text: string): Block[] {
  const blocks: Block[] = [];
  const last = () => blocks[blocks.length - 1];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (isTableLine(line)) {
      if (isDivider(line)) continue;
      const b = last();
      if (b?.kind === "table") b.rows.push(cells(line));
      else blocks.push({ kind: "table", rows: [cells(line)] });
    } else if (line.startsWith("> ") || line === ">") {
      const b = last();
      if (b?.kind === "quote") b.lines.push(line.slice(2));
      else blocks.push({ kind: "quote", lines: [line.slice(2)] });
    } else if (/^\s*[-*•]\s+/.test(line)) {
      const b = last();
      const item = line.replace(/^\s*[-*•]\s+/, "");
      if (b?.kind === "ul") b.items.push(item);
      else blocks.push({ kind: "ul", items: [item] });
    } else if (/^\s*\d+[.)]\s+/.test(line)) {
      const b = last();
      const item = line.replace(/^\s*\d+[.)]\s+/, "");
      if (b?.kind === "ol") b.items.push(item);
      else blocks.push({ kind: "ol", items: [item] });
    } else if (!line.trim()) {
      blocks.push({ kind: "p", lines: [] });
    } else {
      const b = last();
      if (b?.kind === "p" && b.lines.length) b.lines.push(line);
      else blocks.push({ kind: "p", lines: [line] });
    }
  }
  return blocks.filter((b) => b.kind !== "p" || b.lines.length);
}

export function RichText({ text, onCite, active = null }: { text: string; onCite: Cite; active?: number | null }) {
  return (
    <div className="space-y-4 text-[15.5px] leading-[1.75] text-inherit">
      {parse(text).map((b, i) => {
        const k = String(i);
        switch (b.kind) {
          case "p":
            return (
              <p key={k} className="whitespace-pre-wrap">
                {inline(b.lines.join("\n"), onCite, active, k)}
              </p>
            );
          case "quote": {
            const lines = b.lines
              .map((l) => l.replace(/^\s*(?:\.{3}|…|⋯)\s*/, "").replace(/\s*(?:\.{3}|…|⋯)\s*$/, ""))
              .filter((l) => l.trim().length && !/^(?:\.{3}|…|⋯)$/.test(l.trim()));
            if (!lines.length) return null;
            return (
              <blockquote key={k} className="whitespace-pre-wrap border-l-2 border-current/30 pl-4 text-[15px] leading-[1.7] text-inherit">
                {inline(lines.join("\n"), onCite, active, k)}
              </blockquote>
            );
          }
          case "ul":
          case "ol": {
            const List = b.kind;
            return (
              <List
                key={k}
                className={`space-y-1.5 pl-5 ${b.kind === "ul" ? "list-disc marker:text-[#80868b]" : "list-decimal marker:text-[#80868b]"}`}
              >
                {b.items.map((it, j) => (
                  <li key={j} className="pl-1">
                    {inline(it, onCite, active, `${k}-${j}`)}
                  </li>
                ))}
              </List>
            );
          }
          case "table": {
            const [head, ...body] = b.rows;
            return (
              <div key={k} className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="bg-[#f8f9fa]">
                      {head.map((c, j) => (
                        <th key={j} className="whitespace-nowrap px-3 py-2 font-medium text-ink">
                          {inline(c, onCite, active, `${k}-h${j}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {body.map((r, ri) => (
                      <tr key={ri} className="border-t border-line">
                        {r.map((c, j) => (
                          <td key={j} className={`px-3 py-2 text-[#3c4043] ${j === 0 ? "font-medium text-ink" : "tabular-nums"}`}>
                            {inline(c, onCite, active, `${k}-${ri}-${j}`)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
        }
      })}
    </div>
  );
}
