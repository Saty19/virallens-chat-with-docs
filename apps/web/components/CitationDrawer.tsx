"use client";

import { useEffect } from "react";
import type { Citation } from "@/lib/api";
import { IconAlert, IconButton, IconFile, IconX } from "./ui";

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
      <div className="absolute inset-0 animate-fade-in bg-ink/20" onClick={onClose} />
      <section
        role="dialog"
        aria-label={`Source ${c.n}`}
        key={`${c.chunkId}-${c.n}`}
        className="panel relative m-3 flex w-full max-w-[420px] animate-slide-in flex-col overflow-hidden rounded-3xl"
      >
        <header className="flex items-start gap-3 p-5 pb-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f0f4f9] text-muted">
            <IconFile className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-medium text-ink">{c.documentName}</h2>
            <p className="mt-0.5 text-[12px] text-subtle">
              {c.page ? `Page ${c.page}` : "Passage"}
              {` · v${c.version}`}
            </p>
          </div>
          <IconButton label="Close source" onClick={onClose}>
            <IconX />
          </IconButton>
        </header>
        <div className="flex-1 overflow-y-auto px-5 pb-5">
          {c.outdated && (
            <p className="mb-4 flex items-start gap-2 text-[13px] leading-relaxed text-warn">
              <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
              Written from version {c.version}. Ask again to use the latest version.
            </p>
          )}
          <p className="whitespace-pre-wrap text-[15px] leading-[1.7] text-[#3c4043]">{c.snippet}</p>
        </div>
      </section>
    </div>
  );
}
