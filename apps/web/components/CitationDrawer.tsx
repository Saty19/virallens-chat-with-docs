"use client";

import { useEffect } from "react";
import type { Citation } from "@/lib/api";
import { Chip, IconAlert, IconButton, IconX } from "./ui";

/** Slide-over that shows the exact passage behind a citation. */
export function CitationDrawer({ citation, onClose }: { citation: Citation | null; onClose: () => void }) {
  useEffect(() => {
    if (!citation) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [citation, onClose]);

  if (!citation) return null;
  const c = citation;
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 animate-fade-in bg-ink-950/45 backdrop-blur-[2px]" onClick={onClose} />
      <section
        role="dialog"
        aria-label={`Source ${c.n}`}
        key={`${c.chunkId}-${c.n}`}
        className="glass-strong relative m-3 flex w-full max-w-[460px] animate-slide-in flex-col overflow-hidden rounded-2xl"
      >
        <header className="flex items-start gap-3 border-b border-white/[0.08] p-5">
          <span className="flex h-8 min-w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 px-2 text-sm font-semibold text-white">
            {c.n}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Source</p>
            <h2 className="truncate text-base font-semibold text-white">{c.documentName}</h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Chip tone="indigo">Version {c.version}</Chip>
              {c.page && <Chip>Page {c.page}</Chip>}
              {c.outdated && (
                <Chip tone="amber">
                  <IconAlert className="h-3 w-3" /> A newer version exists
                </Chip>
              )}
            </div>
          </div>
          <IconButton label="Close source" onClick={onClose}>
            <IconX />
          </IconButton>
        </header>
        <div className="flex-1 overflow-y-auto p-5">
          {c.outdated && (
            <p className="mb-4 rounded-xl border border-amber-400/25 bg-amber-400/[0.08] px-3.5 py-2.5 text-xs leading-relaxed text-amber-100">
              This answer was written from version {c.version}. The document has been updated since, so ask again to get an answer from the
              latest version.
            </p>
          )}
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-slate-400">Exact passage</p>
          <blockquote className="whitespace-pre-wrap rounded-xl border border-white/10 bg-white/[0.04] p-4 text-[13.5px] leading-relaxed text-slate-100">
            {c.snippet}
          </blockquote>
        </div>
        <footer className="border-t border-white/[0.08] px-5 py-3 text-[11px] text-slate-400">Press Esc to close</footer>
      </section>
    </div>
  );
}
