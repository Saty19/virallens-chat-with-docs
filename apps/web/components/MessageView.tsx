"use client";

import { useState } from "react";
import type { Citation, Message } from "@/lib/api";

const STATUS_NOTE: Partial<Record<Message["status"], { text: string; cls: string }>> = {
  unverified: { text: "This answer cites no sources. Treat it as unverified.", cls: "bg-amber-50 text-amber-800" },
  extractive: { text: "Quoted directly from your documents (no AI model configured).", cls: "bg-sky-50 text-sky-800" },
  not_found: { text: "Not found in your documents.", cls: "bg-slate-100 text-slate-600" },
  error: { text: "Error", cls: "bg-red-50 text-red-700" },
};

/**
 * Renders model output as plain text. Document text is untrusted, so we never inject HTML;
 * the only markup we add is clickable [n] citation chips.
 */
function renderWithCitations(text: string, onCite: (n: number) => void) {
  return text.split(/(\[\d+\])/g).map((part, i) => {
    const m = /^\[(\d+)\]$/.exec(part);
    if (!m) return <span key={i}>{part}</span>;
    const n = Number(m[1]);
    return (
      <button
        key={i}
        onClick={() => onCite(n)}
        className="mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded bg-indigo-100 px-1 align-text-top text-[11px] font-semibold text-indigo-700 hover:bg-indigo-200"
      >
        {n}
      </button>
    );
  });
}

/** Plain text with one extra: runs of "> " lines (verbatim quotes) are shown as quote blocks. */
function renderBody(text: string, onCite: (n: number) => void) {
  const blocks: { quote: boolean; lines: string[] }[] = [];
  for (const line of text.split("\n")) {
    const quote = line.startsWith("> ") || line === ">";
    const last = blocks[blocks.length - 1];
    if (last && last.quote === quote) last.lines.push(quote ? line.slice(2) : line);
    else blocks.push({ quote, lines: [quote ? line.slice(2) : line] });
  }
  return blocks.map((b, i) =>
    b.quote ? (
      <blockquote key={i} className="my-2 border-l-2 border-indigo-200 pl-3 text-slate-700">
        {renderWithCitations(b.lines.join("\n"), onCite)}
      </blockquote>
    ) : (
      <span key={i}>{renderWithCitations(b.lines.join("\n").replace(/^\n+|\n+$/g, ""), onCite)}</span>
    ),
  );
}

export function MessageView({ message }: { message: Message }) {
  const [open, setOpen] = useState<number | null>(null);

  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-indigo-600 px-4 py-2 text-sm text-white">{message.content}</div>
      </div>
    );
  }

  const note = STATUS_NOTE[message.status];
  return (
    <div className="flex justify-start">
      <div className="max-w-[85%] space-y-2">
        <div
          className={`whitespace-pre-wrap rounded-2xl rounded-bl-sm border px-4 py-3 text-sm leading-relaxed ${
            message.status === "removed" ? "border-dashed border-slate-300 italic text-slate-400" : "border-slate-200 bg-white"
          }`}
        >
          {renderBody(message.content, (n) => setOpen(open === n ? null : n))}
        </div>
        {note && message.status !== "not_found" && <p className={`rounded px-2 py-1 text-xs ${note.cls}`}>{note.text}</p>}
        {message.citations.length > 0 && (
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500">Sources</p>
            {message.citations.map((c) => (
              <SourceCard key={c.n} c={c} open={open === c.n} onToggle={() => setOpen(open === c.n ? null : c.n)} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function SourceCard({ c, open, onToggle }: { c: Citation; open: boolean; onToggle: () => void }) {
  return (
    <div className={`rounded-lg border text-xs ${open ? "border-indigo-300 bg-indigo-50/50" : "border-slate-200 bg-white"}`}>
      <button onClick={onToggle} className="flex w-full items-center gap-2 px-3 py-2 text-left">
        <span className="flex h-5 min-w-5 items-center justify-center rounded bg-indigo-100 px-1 font-semibold text-indigo-700">{c.n}</span>
        <span className="truncate font-medium">{c.documentName}</span>
        <span className="shrink-0 text-slate-500">
          v{c.version}
          {c.page ? ` · page ${c.page}` : ""}
        </span>
        {c.outdated && <span className="shrink-0 rounded bg-amber-100 px-1.5 text-amber-800">older version</span>}
        <span className="ml-auto text-slate-400">{open ? "Hide" : "Show"}</span>
      </button>
      {open && <pre className="whitespace-pre-wrap border-t border-slate-200 px-3 py-2 font-sans text-slate-700">{c.snippet}</pre>}
    </div>
  );
}
