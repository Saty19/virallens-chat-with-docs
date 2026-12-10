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
          className={`mx-0.5 inline-flex h-[18px] min-w-[18px] animate-pop items-center justify-center rounded-md px-1 align-[2px] text-[10.5px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aqua-300/70 ${
            active === n ? "bg-aqua-300 text-ink-950" : "bg-indigo-400/25 text-indigo-100 hover:bg-aqua-300 hover:text-ink-950"
          }`}
        >
          {n}
        </button>
      );
    }
    if (/^\*\*[^*]+\*\*$/.test(part))
      return (
        <strong key={k} className="font-semibold text-white">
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
    <div className="space-y-3">
      {parse(text).map((b, i) => {
        const k = String(i);
        switch (b.kind) {
          case "p":
            return (
              <p key={k} className="whitespace-pre-wrap">
                {inline(b.lines.join("\n"), onCite, active, k)}
              </p>
            );
          case "quote":
            return (
              <blockquote
                key={k}
                className="whitespace-pre-wrap rounded-r-lg border-l-2 border-aqua-300/60 bg-white/[0.03] py-1.5 pl-3.5 pr-2 text-slate-200"
              >
                {inline(b.lines.join("\n"), onCite, active, k)}
              </blockquote>
            );
          case "ul":
          case "ol": {
            const List = b.kind;
            return (
              <List
                key={k}
                className={`space-y-1.5 pl-5 ${b.kind === "ul" ? "list-disc marker:text-aqua-300/70" : "list-decimal marker:text-slate-400"}`}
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
              <div key={k} className="overflow-x-auto rounded-xl border border-white/10">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="bg-white/[0.06]">
                      {head.map((c, j) => (
                        <th key={j} className="whitespace-nowrap px-3 py-2 font-semibold text-white">
                          {inline(c, onCite, active, `${k}-h${j}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {body.map((r, ri) => (
                      <tr key={ri} className="border-t border-white/[0.07] transition-colors hover:bg-white/[0.04]">
                        {r.map((c, j) => (
                          <td key={j} className={`px-3 py-2 text-slate-200 ${j === 0 ? "font-medium" : "tabular-nums"}`}>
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
