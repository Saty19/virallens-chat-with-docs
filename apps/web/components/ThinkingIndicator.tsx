"use client";

import type { AskStage } from "@/lib/api";
import { SparkleDots } from "./ui";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function label(stage: AskStage | null) {
  if (!stage) return "Thinking…";
  if (stage.stage === "searching") return "Searching your documents…";
  if (stage.stage === "reading") return `Reading ${plural(stage.passages, "passage")} from ${plural(stage.documents, "document")}…`;
  return "Writing your answer…";
}

/** Full-canvas generating state, matching Gemini’s large silk-wave card. */
export function GeneratingCanvas({ stage }: { stage: AskStage | null }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 pb-36 pt-8">
      <p className="mb-5 flex items-center gap-2 text-sm text-muted" aria-live="polite">
        <SparkleDots />
        {label(stage)}
      </p>
      <div className="relative h-[min(58vh,520px)] w-full max-w-[540px] overflow-hidden rounded-[28px] bg-[#e3e6eb]">
        <span className="pointer-events-none absolute -left-1/3 top-[-20%] h-[160%] w-[80%] animate-silk rounded-full bg-white blur-[64px]" />
        <span className="pointer-events-none absolute bottom-[-30%] right-[-10%] h-[130%] w-[60%] animate-silk-b rounded-full bg-white blur-[72px]" />
      </div>
    </div>
  );
}

/** Compact inline thinking row used once a conversation already has messages. */
export function ThinkingIndicator({ stage }: { stage: AskStage | null }) {
  return (
    <div className="flex animate-fade-up gap-3" aria-live="polite">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center">
        <SparkleDots />
      </div>
      <div className="min-w-0 max-w-[85%] flex-1">
        <p key={label(stage)} className="animate-fade-up text-sm text-muted">
          {label(stage)}
        </p>
        <div className="mt-4 space-y-2.5" aria-hidden>
          <div className="skeleton h-3 w-[92%] rounded-full" />
          <div className="skeleton h-3 w-[78%] rounded-full" />
          <div className="skeleton h-3 w-[54%] rounded-full" />
        </div>
      </div>
    </div>
  );
}
