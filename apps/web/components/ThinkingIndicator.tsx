"use client";

import type { AskStage } from "@/lib/api";
import { Sparkle, SparkleDots } from "./ui";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function label(stage: AskStage | null) {
  if (!stage) return "Thinking…";
  if (stage.stage === "searching") return "Searching your documents…";
  if (stage.stage === "reading") return `Reading ${plural(stage.passages, "passage")} from ${plural(stage.documents, "document")}…`;
  return "Writing your answer…";
}

export function PremiumLoader({ text }: { text: string }) {
  return (
    <div className="flex min-h-full w-full flex-1 flex-col items-center justify-center px-6">
      <div className="relative h-[88px] w-[88px]">
        <span
          className="absolute inset-0 rounded-full"
          style={{
            background: "conic-gradient(from 0deg, transparent 0 62%, rgba(255,255,255,0.95) 82%, transparent 100%)",
            WebkitMask: "radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1.5px))",
            mask: "radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1.5px))",
            animation: "loader-spin 1.6s linear infinite",
          }}
        />
        <span className="absolute inset-[26%] flex items-center justify-center">
          <Sparkle className="h-8 w-8 [animation:loader-breathe_2.4s_ease-in-out_infinite]" />
        </span>
      </div>
      <p
        key={text}
        className="mt-8 animate-fade-up text-center text-sm font-medium tracking-[0.06em] text-white/90"
        aria-live="polite"
      >
        {text}
      </p>
    </div>
  );
}

/** Full-canvas generating state. */
export function GeneratingCanvas({ stage }: { stage: AskStage | null }) {
  return <PremiumLoader text={label(stage)} />;
}

/** Compact inline thinking row used once a conversation already has messages. */
export function ThinkingIndicator({ stage, light = false }: { stage: AskStage | null; light?: boolean }) {
  return (
    <div className="flex animate-fade-up gap-3" aria-live="polite">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center">
        <SparkleDots className={light ? "text-muted" : "text-white/80"} />
      </div>
      <div className="min-w-0 max-w-[85%] flex-1">
        <p key={label(stage)} className={`animate-fade-up text-sm ${light ? "text-muted" : "text-white/80"}`}>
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
