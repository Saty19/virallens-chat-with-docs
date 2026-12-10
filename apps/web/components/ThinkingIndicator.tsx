"use client";

import type { AskStage } from "@/lib/api";
import { Avatar } from "./MessageView";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function label(stage: AskStage | null) {
  if (!stage) return "Thinking…";
  if (stage.stage === "searching") return "Searching your documents…";
  if (stage.stage === "reading") return `Reading ${plural(stage.passages, "passage")} from ${plural(stage.documents, "document")}…`;
  return "Writing your answer…";
}

const STEPS = ["searching", "reading", "writing"] as const;

/** Gemini-style "working on it": a spinning ring, live stage text with a shimmer, and skeleton lines. */
export function ThinkingIndicator({ stage }: { stage: AskStage | null }) {
  const current = stage ? STEPS.indexOf(stage.stage) : -1;
  return (
    <div className="flex animate-fade-up gap-3" aria-live="polite">
      <Avatar spinning />
      <div className="min-w-0 max-w-[85%] flex-1">
        <p key={label(stage)} className="animate-fade-up text-sm font-medium">
          <span className="text-gradient animate-gradient-text [animation-duration:1.6s]">{label(stage)}</span>
        </p>
        <div className="mt-2 flex gap-1.5" aria-hidden>
          {STEPS.map((s, i) => (
            <span
              key={s}
              className={`h-1 w-8 rounded-full transition-all duration-500 ${i < current ? "bg-aqua-300/70" : i === current ? "skeleton w-12" : "bg-white/10"}`}
            />
          ))}
        </div>
        <div className="mt-4 space-y-2.5" aria-hidden>
          <div className="skeleton h-3 w-[92%] rounded-full" />
          <div className="skeleton h-3 w-[78%] rounded-full [animation-delay:120ms]" />
          <div className="skeleton h-3 w-[54%] rounded-full [animation-delay:240ms]" />
        </div>
      </div>
    </div>
  );
}
