"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, IconBook, IconLayers, IconShield, Logo } from "./ui";

const FEATURES = [
  {
    icon: IconBook,
    title: "Every answer shows its source",
    text: "Click a citation to see the exact passage, document, version and page.",
  },
  {
    icon: IconShield,
    title: "Honest when it doesn't know",
    text: 'If your documents don\'t cover a question, you get a clear "not found", not a guess.',
  },
  {
    icon: IconLayers,
    title: "Versions handled for you",
    text: "Upload a new version and answers switch to it; older answers are flagged.",
  },
];

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isSignup = mode === "signup";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await (isSignup ? api.signup(email, password) : api.login(email, password));
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  const input =
    "h-11 w-full rounded-xl border border-white/12 bg-white/[0.05] px-3.5 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-aqua-300/60 focus:bg-white/[0.08] focus:ring-4 focus:ring-aqua-400/10";

  return (
    <main className="mx-auto grid min-h-screen max-w-6xl items-center gap-12 px-6 py-10 lg:grid-cols-[1.1fr_1fr]">
      <section className="hidden animate-fade-up lg:block">
        <Logo />
        <h1 className="mt-10 text-5xl font-semibold leading-[1.1] tracking-tight text-white">
          Ask your documents.
          <br />
          <span className="text-gradient animate-gradient-text">Trust every answer.</span>
        </h1>
        <p className="mt-5 max-w-md text-base leading-relaxed text-slate-300">
          Upload contracts, policies or notes and ask questions in plain language. DocChat answers only from what you uploaded, and shows
          you where.
        </p>
        <ul className="mt-10 space-y-5">
          {FEATURES.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="flex animate-fade-up gap-4" style={{ animationDelay: `${150 + i * 90}ms` }}>
              <div className="glass flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-aqua-300">
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-medium text-white">{title}</p>
                <p className="mt-0.5 text-sm text-slate-400">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto w-full max-w-md animate-fade-up [animation-delay:80ms]">
        <div className="mb-8 lg:hidden">
          <Logo />
        </div>
        <form onSubmit={submit} className="glass rounded-3xl p-8">
          <h2 className="text-2xl font-semibold tracking-tight text-white">{isSignup ? "Create your account" : "Welcome back"}</h2>
          <p className="mt-1.5 text-sm text-slate-400">
            {isSignup ? "It takes ten seconds. Your documents stay private to you." : "Sign in to pick up where you left off."}
          </p>
          <div className="mt-7 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-300">Email</span>
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={input}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-300">Password</span>
              <input
                type="password"
                required
                minLength={8}
                autoComplete={isSignup ? "new-password" : "current-password"}
                placeholder={isSignup ? "At least 8 characters" : "Your password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={input}
              />
            </label>
          </div>
          {error && (
            <p
              role="alert"
              className="mt-4 animate-fade-in rounded-xl border border-rose-400/25 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200"
            >
              {error}
            </p>
          )}
          <Button disabled={busy} className="mt-6 h-11 w-full">
            {busy ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> Please wait…
              </>
            ) : isSignup ? (
              "Create account"
            ) : (
              "Sign in"
            )}
          </Button>
          <p className="mt-6 text-center text-sm text-slate-400">
            {isSignup ? "Already have an account? " : "New here? "}
            <Link href={isSignup ? "/login" : "/signup"} className="font-medium text-aqua-300 hover:text-aqua-400 hover:underline">
              {isSignup ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </form>
      </section>
    </main>
  );
}
