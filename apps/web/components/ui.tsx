"use client";

import { useEffect, useState } from "react";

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
export const IconSend = icon(<path d="M12 19V5M6 11l6-6 6 6" />);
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
export const IconCopy = icon(
  <>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </>,
);
export const IconFile = icon(
  <>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
    <path d="M14 3v5h5" />
  </>,
);
export const IconMore = icon(
  <>
    <circle cx="12" cy="5" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="12" cy="19" r="1.2" fill="currentColor" stroke="none" />
  </>,
);
export const IconEdit = icon(
  <>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </>,
);
export const IconChevron = icon(<path d="M6 9l6 6 6-6" />);
export const IconSettings = icon(
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H8.5A1.7 1.7 0 0 0 9.5 3.1V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V8.5a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </>,
);

/** Four-point sparkle in Google colours (solid fills, no gradient). */
export function Sparkle({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path fill="#4285F4" d="M12 2l2.2 8.2L12 12l-2.2-1.8Z" />
      <path fill="#EA4335" d="M22 12l-8.2 2.2L12 12l1.8-2.2Z" />
      <path fill="#FBBC05" d="M12 22l-2.2-8.2L12 12l2.2 1.8Z" />
      <path fill="#34A853" d="M2 12l8.2-2.2L12 12l-1.8 2.2Z" />
    </svg>
  );
}

export function SparkleDots({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 ${className}`} aria-hidden>
      {[0, 1, 2].map((i) => (
        <svg
          key={i}
          viewBox="0 0 12 12"
          className="h-3 w-3 animate-spark text-white/80"
          style={{ animationDelay: `${i * 180}ms` }}
        >
          <path fill="currentColor" d="M6 0l1.2 4.4L6 6 4.8 4.4ZM12 6l-4.4 1.2L6 6l1.2-1.6ZM6 12l-1.2-4.4L6 6l1.2 1.6ZM0 6l4.4-1.2L6 6 4.8 7.2Z" />
        </svg>
      ))}
    </span>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <Sparkle className="h-7 w-7" />
      {!compact && <p className="text-[18px] font-medium tracking-tight">DocChat</p>}
    </div>
  );
}

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-0";

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "danger" | "subtle" | "pill";
  size?: "sm" | "md";
}) {
  const base = `inline-flex items-center justify-center gap-2 font-medium transition duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 ${focus}`;
  const sizes = { sm: "h-8 px-3 text-xs", md: "h-10 px-4 text-sm" };
  const variants = {
    primary: "rounded-full bg-brand text-white hover:bg-brand-hover",
    ghost: "rounded-full border border-line bg-surface text-ink hover:bg-hover",
    subtle: "rounded-full text-ink hover:bg-hover",
    danger: "rounded-full text-danger hover:bg-red-50",
    pill: "rounded-full border border-line bg-surface text-ink shadow-sm hover:bg-hover",
  };
  return <button className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...props} />;
}

export function IconButton({ label, className = "", type = "button", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-hover hover:text-ink ${focus} ${className}`}
      {...props}
    />
  );
}

type Tone = "green" | "indigo" | "rose" | "amber" | "slate" | "sky";
const tones: Record<Tone, string> = {
  green: "bg-green-50 text-ok",
  indigo: "bg-blue-50 text-brand",
  rose: "bg-red-50 text-danger",
  amber: "bg-amber-50 text-warn",
  slate: "bg-hover text-muted",
  sky: "bg-sky-50 text-sky-800",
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
    <span title={title} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function Dot({ tone, pulse }: { tone: "green" | "indigo" | "rose" | "amber"; pulse?: boolean }) {
  const c = {
    green: "bg-ok",
    indigo: "bg-brand",
    rose: "bg-danger",
    amber: "bg-warn",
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
      className="h-1.5 w-full overflow-hidden rounded-full bg-line"
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-500 ease-out ${tone === "rose" ? "bg-danger" : "bg-brand"}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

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
      <div className="absolute inset-0 animate-fade-in bg-ink/30" onClick={() => close(false)} />
      <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="panel relative w-full max-w-md animate-pop rounded-3xl p-6">
        <h2 id="confirm-title" className="text-base font-semibold text-ink">
          {state.title}
        </h2>
        <div className="mt-2 text-sm leading-relaxed text-muted">{state.body}</div>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => close(false)}>
            {state.cancel ?? "Cancel"}
          </Button>
          <Button autoFocus onClick={() => close(true)} className={state.danger ? "bg-danger hover:bg-red-700" : ""}>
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
