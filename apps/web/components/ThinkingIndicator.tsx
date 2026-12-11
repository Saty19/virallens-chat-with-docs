"use client";

import type { AskStage } from "@/lib/api";
import { Sparkle } from "./ui";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function label(stage: AskStage | null) {
  if (!stage) return "Thinking";
  if (stage.stage === "searching") return "Searching your documents";
  if (stage.stage === "reading") return `Reading ${plural(stage.passages, "passage")} from ${plural(stage.documents, "document")}`;
  return "Writing your answer";
}

/** Three dots that rise in turn. Sits after the status words. */
function WritingDots({ light }: { light: boolean }) {
  return (
    <span className="inline-flex items-end gap-[5px] pb-0.5" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className={`h-[5px] w-[5px] rounded-full ${light ? "bg-[#5f6368]" : "bg-white"}`}
          style={{ animation: "write-dot 1.15s ease-in-out infinite", animationDelay: `${i * 140}ms` }}
        />
      ))}
    </span>
  );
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

/** Compact status once a conversation already has messages. The motion follows the words. */
export function ThinkingIndicator({ stage, light = false }: { stage: AskStage | null; light?: boolean }) {
  return (
    <div className="animate-fade-up" aria-live="polite">
      <p key={label(stage)} className={`flex items-center gap-2.5 text-sm ${light ? "text-muted" : "text-white/85"}`}>
        <span>{label(stage)}</span>
        <WritingDots light={light} />
      </p>
      <div
        className={`mt-3.5 h-[3px] w-36 overflow-hidden rounded-full ${light ? "bg-[#e8eaed]" : "bg-white/15"}`}
        aria-hidden
      >
        <span
          className={`block h-full w-2/5 rounded-full ${light ? "bg-[#80868b]" : "bg-white/70"}`}
          style={{ animation: "write-sweep 1.35s ease-in-out infinite" }}
        />
      </div>
    </div>
  );
}
