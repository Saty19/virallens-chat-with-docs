"use client";

import { useEffect, useState } from "react";
import type { Citation, Message } from "@/lib/api";
import { RichText } from "./RichText";
import { Chip, IconAlert, IconQuote, IconSearch, Sparkle, usePrefersReducedMotion } from "./ui";

const STATUS_NOTE: Partial<Record<Message["status"], { text: string; tone: "amber" | "sky" | "rose" }>> = {
  unverified: {
    text: "This answer cites no sources. Treat it as unverified.",
    tone: "amber",
  },
  extractive: {
    text: "Quoted directly from your documents (no AI model is set up).",
    tone: "sky",
  },
  error: { text: "Something went wrong", tone: "rose" },
};

/** Reveals text word by word, like a model typing; instant when motion is reduced. */
function useReveal(text: string, enabled: boolean) {
  const reduced = usePrefersReducedMotion();
  const [shown, setShown] = useState(enabled ? 0 : text.length);
  useEffect(() => {
    if (!enabled || reduced) {
      setShown(text.length);
      return;
    }
    let pos = 0;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      // About 90 characters per second, but never slower than 2.5 s total.
      const rate = Math.max(90, text.length / 2.5) / 1000;
      pos = Math.min(text.length, pos + (now - last) * rate);
      last = now;
      // Snap to the end of a word so chips and words never appear half-drawn.
      let cut = Math.floor(pos);
      const lineStart = text.lastIndexOf("\n", cut - 1) + 1;
      // Table rows appear whole, so a half-typed row never flashes as plain text.
      const end = text.startsWith("|", lineStart) ? text.indexOf("\n", cut) : text.indexOf(" ", cut);
      cut = end === -1 ? text.length : Math.max(cut, end);
      pos = Math.max(pos, cut);
      setShown(cut);
      if (pos < text.length) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [text, enabled, reduced]);
  return { visible: text.slice(0, shown), done: shown >= text.length };
}

interface Props {
  message: Message;
  fresh?: boolean;
  activeCitation?: number | null;
  onCite: (c: Citation) => void;
}

export function MessageView({ message, fresh = false, activeCitation = null, onCite }: Props) {
  const { visible, done } = useReveal(message.content, fresh && message.role === "assistant");

  if (message.role === "user") {
    return (
      <div className="flex animate-fade-up justify-end">
        <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-gradient-to-br from-indigo-500/90 to-violet-600/90 px-4 py-2.5 text-[14.5px] leading-relaxed text-white shadow-lg shadow-indigo-950/40">
          {message.content}
        </div>
      </div>
    );
  }

  const cite = (n: number) => {
    const c = message.citations.find((x) => x.n === n);
    if (c) onCite(c);
  };
  const note = STATUS_NOTE[message.status];

  if (message.status === "not_found") {
    return (
      <div className="flex animate-fade-up gap-3">
        <Avatar />
        <div className="glass max-w-[85%] rounded-2xl rounded-tl-md px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-medium text-white">
            <IconSearch className="h-4 w-4 text-slate-400" /> Not in your documents
          </p>
          <p className="mt-1 text-[14.5px] leading-relaxed text-slate-300">{visible}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex animate-fade-up gap-3">
      <Avatar />
      <div className="min-w-0 max-w-[85%] flex-1 space-y-2.5">
        <div
          className={`rounded-2xl rounded-tl-md px-4 py-3 text-[14.5px] leading-relaxed ${
            message.status === "removed"
              ? "border border-dashed border-white/20 italic text-slate-400"
              : message.status === "error"
                ? "border border-rose-400/25 bg-rose-500/10 text-rose-100"
                : "glass text-slate-100"
          }`}
        >
          <RichText text={visible} onCite={cite} active={activeCitation} />
          {!done && <span className="mt-1 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-aqua-300/80" />}
        </div>
        {done && note && message.status !== "error" && (
          <p className="animate-fade-in">
            <Chip tone={note.tone}>
              {message.status === "extractive" ? <IconQuote className="h-3 w-3" /> : <IconAlert className="h-3 w-3" />}
              {note.text}
            </Chip>
          </p>
        )}
        {done && message.citations.length > 0 && (
          <div className="animate-fade-up">
            <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500">Sources</p>
            <div className="flex flex-wrap gap-1.5">
              {message.citations.map((c, i) => (
                <button
                  key={c.n}
                  onClick={() => onCite(c)}
                  style={{ animationDelay: `${i * 60}ms` }}
                  className={`inline-flex max-w-full animate-fade-up items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aqua-300/70 ${
                    activeCitation === c.n
                      ? "border-aqua-300/60 bg-aqua-400/15 text-white"
                      : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/25 hover:text-white"
                  }`}
                >
                  <span className="flex h-4 min-w-4 items-center justify-center rounded bg-indigo-400/30 px-1 text-[10px] font-semibold text-indigo-100">
                    {c.n}
                  </span>
                  <span className="truncate font-medium">{c.documentName}</span>
                  <span className="shrink-0 text-slate-400">
                    v{c.version}
                    {c.page ? ` · p.${c.page}` : ""}
                  </span>
                  {c.outdated && <span className="shrink-0 rounded bg-amber-400/15 px-1 text-[10px] text-amber-200">older version</span>}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function Avatar({ spinning = false }: { spinning?: boolean }) {
  return (
    <div className="relative mt-0.5 h-8 w-8 shrink-0">
      {spinning && (
        <span className="absolute -inset-[3px] animate-spin-slow rounded-full bg-[conic-gradient(from_0deg,#818cf8,#67e8f9,#f0abfc,#818cf8)] opacity-90 blur-[1px]" />
      )}
      <span className="glass-strong relative flex h-8 w-8 items-center justify-center rounded-full">
        <Sparkle className="h-4 w-4" />
      </span>
    </div>
  );
}
