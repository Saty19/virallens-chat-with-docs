"use client";

import { useEffect, useState } from "react";
import type { Citation, Message } from "@/lib/api";
import { RichText } from "./RichText";
import { IconAlert, IconCheck, IconCopy, IconFile, IconSearch, Sparkle, usePrefersReducedMotion } from "./ui";

function displayContent(message: Message) {
  if (message.status !== "extractive") return message.content;
  return message.content.replace(/^No language model is configured[\s\S]*?:\n+/, "");
}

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
      const rate = Math.max(90, text.length / 2.5) / 1000;
      pos = Math.min(text.length, pos + (now - last) * rate);
      last = now;
      let cut = Math.floor(pos);
      const lineStart = text.lastIndexOf("\n", cut - 1) + 1;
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
  light?: boolean;
  fresh?: boolean;
  activeCitation?: number | null;
  onCite: (c: Citation) => void;
}

export function MessageView({ message, light = false, fresh = false, activeCitation = null, onCite }: Props) {
  const body = displayContent(message);
  const { visible, done } = useReveal(body, fresh && message.role === "assistant");
  const [copied, setCopied] = useState(false);

  if (message.role === "user") {
    return (
      <div className="flex animate-fade-up justify-end">
        <div className="max-w-[min(72%,42rem)] whitespace-pre-wrap rounded-[24px] bg-[#f0f4f9] px-5 py-3 text-[15.5px] leading-relaxed text-ink">
          {message.content}
        </div>
      </div>
    );
  }

  const cite = (n: number) => {
    const c = message.citations.find((x) => x.n === n);
    if (c) onCite(c);
  };

  async function copy() {
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  }

  if (message.status === "not_found") {
    return (
      <div className="flex animate-fade-up gap-3.5">
        <Avatar />
        <div className="min-w-0 flex-1 pt-0.5">
          <p className={`flex items-center gap-2 text-[15px] font-medium ${light ? "text-ink" : "text-white"}`}>
            <IconSearch className={`h-4 w-4 ${light ? "text-muted" : "text-white/70"}`} /> Not in your documents
          </p>
          <p className={`mt-2 text-[15.5px] leading-relaxed ${light ? "text-muted" : "text-white/75"}`}>{visible}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="group/msg flex animate-fade-up gap-3.5">
      <Avatar />
      <div className="min-w-0 flex-1 pt-0.5">
        <div
          className={
            message.status === "removed"
              ? "italic text-muted"
              : message.status === "error"
                ? "rounded-2xl bg-red-50 px-4 py-3 text-danger"
                : light
                  ? "text-ink"
                  : "text-white"
          }
        >
          <RichText text={visible} onCite={cite} active={activeCitation} />
          {!done && <span className="mt-1 inline-block h-4 w-[2px] animate-pulse bg-ink/50" />}
        </div>

        {done && (
          <div className="mt-3 flex items-center gap-1">
            <button
              type="button"
              onClick={() => void copy()}
              aria-label={copied ? "Copied" : "Copy answer"}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg opacity-0 transition group-hover/msg:opacity-100 focus-visible:opacity-100 ${
                light ? "text-subtle hover:bg-hover hover:text-ink" : "text-white/50 hover:bg-white/10 hover:text-white"
              }`}
            >
              {copied ? <IconCheck className="h-4 w-4" /> : <IconCopy className="h-4 w-4" />}
            </button>
            {message.status === "extractive" && (
              <span className={`text-[12px] ${light ? "text-subtle" : "text-white/60"}`}>Quoted from your documents</span>
            )}
            {message.status === "unverified" && (
              <span className="inline-flex items-center gap-1 text-[12px] text-warn">
                <IconAlert className="h-3.5 w-3.5" /> No sources
              </span>
            )}
          </div>
        )}

        {done && message.citations.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {message.citations.map((c) => (
              <button
                key={c.n}
                onClick={() => onCite(c)}
                className={`flex max-w-[240px] items-center gap-2.5 rounded-2xl border px-3 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
                  activeCitation === c.n ? "border-ink/20 bg-[#f0f4f9]" : "border-line bg-surface hover:bg-[#f8f9fa]"
                }`}
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f0f4f9] text-muted">
                  <IconFile className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium text-ink">{c.documentName}</span>
                  {(c.page || c.outdated) && (
                    <span className="block text-[11px] text-subtle">
                      {c.page ? `Page ${c.page}` : ""}
                      {c.outdated ? `${c.page ? " · " : ""}older version` : ""}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function Avatar() {
  return (
    <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center">
      <Sparkle className="h-[18px] w-[18px]" />
    </span>
  );
}
