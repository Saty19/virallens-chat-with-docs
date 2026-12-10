"use client";

import { useEffect, useId, useState } from "react";

/* ---------- Icons (inline, stroke-based, 1.75px) ---------- */
type IconProps = { className?: string };
const icon = (d: React.ReactNode) =>
  function Icon({ className = "h-4 w-4" }: IconProps) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden
      >
        {d}
      </svg>
    );
  };
export const IconPlus = icon(<path d="M12 5v14M5 12h14" />);
export const IconSend = icon(<path d="M5 12h13M13 6l6 6-6 6" />);
export const IconUpload = icon(
  <>
    <path d="M12 16V4M7 9l5-5 5 5" />
    <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
  </>,
);
export const IconTrash = icon(<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3" />);
export const IconLayers = icon(<path d="M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5" />);
export const IconChat = icon(<path d="M5 18 3 21V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5Z" />);
export const IconX = icon(<path d="M6 6l12 12M18 6 6 18" />);
export const IconAlert = icon(
  <>
    <path d="M12 9v4M12 17h.01" />
    <path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
  </>,
);
export const IconShield = icon(<path d="M12 3 4 6v6c0 5 3.4 8.3 8 9 4.6-.7 8-4 8-9V6l-8-3Z" />);
export const IconCheck = icon(<path d="m5 12 4 4 10-10" />);
export const IconSearch = icon(
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </>,
);
export const IconMenu = icon(<path d="M4 6h16M4 12h16M4 18h16" />);
export const IconFolder = icon(<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />);
export const IconLogout = icon(<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4" />);
export const IconQuote = icon(<path d="M7 7h4v4H7c0 3 1 4 3 5M14 7h4v4h-4c0 3 1 4 3 5" />);
export const IconBook = icon(<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5ZM8 7h7" />);

/** The app mark: a sparkle, like a spark of insight. */
export function Sparkle({ className = "h-5 w-5" }: IconProps) {
  // Unique per instance: a shared id breaks when the first copy sits in a hidden panel.
  const id = `spark-${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a5b4fc" />
          <stop offset="0.55" stopColor="#67e8f9" />
          <stop offset="1" stopColor="#f0abfc" />
        </linearGradient>
      </defs>
      <path fill={`url(#${id})`} d="M12 2c.6 4.7 3.3 7.4 8 8-4.7.6-7.4 3.3-8 8-.6-4.7-3.3-7.4-8-8 4.7-.6 7.4-3.3 8-8Z" />
      <path
        fill={`url(#${id})`}
        opacity=".7"
        d="M19 15c.25 1.8 1.2 2.75 3 3-1.8.25-2.75 1.2-3 3-.25-1.8-1.2-2.75-3-3 1.8-.25 2.75-1.2 3-3Z"
      />
    </svg>
  );
}

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="glass flex h-9 w-9 items-center justify-center rounded-xl">
        <Sparkle />
      </div>
      <div className="leading-tight">
        <p className="text-[15px] font-semibold tracking-tight text-white">DocChat</p>
        <p className="text-[11px] text-slate-400">Answers with sources</p>
      </div>
    </div>
  );
}

/* ---------- Buttons, chips, progress ---------- */
const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aqua-300/70 focus-visible:ring-offset-0";

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "danger" | "subtle";
  size?: "sm" | "md";
}) {
  const base = `inline-flex items-center justify-center gap-2 rounded-xl font-medium transition duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 ${focus}`;
  const sizes = { sm: "h-8 px-3 text-xs", md: "h-10 px-4 text-sm" };
  const variants = {
    primary:
      "bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500 bg-[length:200%_100%] bg-left text-white shadow-lg shadow-indigo-900/40 hover:bg-right hover:shadow-indigo-700/40 [transition:background-position_.5s,box-shadow_.2s,transform_.1s]",
    ghost: "border border-white/12 bg-white/[0.04] text-slate-200 hover:border-white/25 hover:bg-white/[0.09]",
    subtle: "text-slate-300 hover:bg-white/[0.07] hover:text-white",
    danger: "text-rose-300 hover:bg-rose-500/10 hover:text-rose-200",
  };
  return <button className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...props} />;
}

export function IconButton({ label, className = "", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.08] hover:text-white ${focus} ${className}`}
      {...props}
    />
  );
}

type Tone = "green" | "indigo" | "rose" | "amber" | "slate" | "sky";
const tones: Record<Tone, string> = {
  green: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
  indigo: "border-indigo-400/30 bg-indigo-400/12 text-indigo-200",
  rose: "border-rose-400/30 bg-rose-400/10 text-rose-200",
  amber: "border-amber-400/30 bg-amber-400/10 text-amber-200",
  slate: "border-white/10 bg-white/[0.05] text-slate-300",
  sky: "border-sky-400/30 bg-sky-400/10 text-sky-200",
};
export function Chip({
  tone = "slate",
  children,
  className = "",
  title,
}: {
  tone?: Tone;
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Dot({ tone, pulse }: { tone: "green" | "indigo" | "rose" | "amber"; pulse?: boolean }) {
  const c = {
    green: "bg-emerald-400",
    indigo: "bg-indigo-400",
    rose: "bg-rose-400",
    amber: "bg-amber-400",
  }[tone];
  return (
    <span className="relative inline-flex h-1.5 w-1.5">
      {pulse && <span className={`absolute inset-0 animate-ping rounded-full ${c} opacity-70`} />}
      <span className={`relative h-1.5 w-1.5 rounded-full ${c}`} />
    </span>
  );
}

export function Progress({ value, tone = "brand" }: { value: number; tone?: "brand" | "rose" }) {
  const pct = Math.max(4, Math.min(100, Math.round(value * 100)));
  return (
    <div
      className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]"
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-500 ease-out ${tone === "rose" ? "bg-rose-400" : "animate-stripes bg-gradient-to-r from-indigo-400 via-violet-400 to-cyan-300"}`}
        style={{
          width: `${pct}%`,
          ...(tone === "brand"
            ? {
                backgroundImage:
                  "linear-gradient(135deg, rgb(255 255 255 / .18) 25%, transparent 25%, transparent 50%, rgb(255 255 255 / .18) 50%, rgb(255 255 255 / .18) 75%, transparent 75%), linear-gradient(90deg, #818cf8, #a78bfa, #67e8f9)",
                backgroundSize: "24px 24px, 100% 100%",
              }
            : {}),
        }}
      />
    </div>
  );
}

/* ---------- Confirm dialog (replaces window.confirm) ---------- */
export interface ConfirmOptions {
  title: string;
  body: React.ReactNode;
  confirm: string;
  cancel?: string;
  danger?: boolean;
}

export function useConfirm() {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const ask = (opts: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ ...opts, resolve }));
  const close = (ok: boolean) => {
    state?.resolve(ok);
    setState(null);
  };
  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const dialog = state ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 animate-fade-in bg-ink-950/60 backdrop-blur-sm" onClick={() => close(false)} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="glass-strong relative w-full max-w-md animate-pop rounded-2xl p-6"
      >
        <h2 id="confirm-title" className="text-base font-semibold text-white">
          {state.title}
        </h2>
        <div className="mt-2 text-sm leading-relaxed text-slate-300">{state.body}</div>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => close(false)}>
            {state.cancel ?? "Cancel"}
          </Button>
          <Button autoFocus onClick={() => close(true)} className={state.danger ? "!bg-none bg-rose-500 hover:bg-rose-400" : ""}>
            {state.confirm}
          </Button>
        </div>
      </div>
    </div>
  ) : null;
  return [dialog, ask] as const;
}

export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}
