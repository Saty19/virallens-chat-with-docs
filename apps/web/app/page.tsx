"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CitationDrawer } from "@/components/CitationDrawer";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { MessageView } from "@/components/MessageView";
import { ThinkingIndicator } from "@/components/ThinkingIndicator";
import {
  Button,
  Chip,
  IconButton,
  IconChat,
  IconFolder,
  IconLogout,
  IconMenu,
  IconPlus,
  IconSend,
  IconTrash,
  IconX,
  Logo,
  Sparkle,
  useConfirm,
} from "@/components/ui";
import { api, ApiError, type AskStage, type Citation, type Conversation, type DocumentItem, type Message, type User } from "@/lib/api";

// Common questions for contracts and policies; a click asks them straight away.
const SUGGESTIONS = [
  "What are the payment terms?",
  "What are the pricing plans?",
  "How can this agreement be terminated?",
  "What is the annual leave policy?",
];

/** "gemini:gemini-3.1-flash-lite" -> "Gemini 3.1 Flash Lite" */
function prettyModel(llm: string | null) {
  if (!llm) return "Quotes only (no AI model)";
  const id = llm.split(":").pop() ?? llm;
  return id
    .split(/[-_]/)
    .map((w) => (/^\d/.test(w) ? w : w[0].toUpperCase() + w.slice(1)))
    .join(" ")
    .replace(/^Gpt/, "GPT");
}

export default function Home() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [llm, setLlm] = useState<string | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [fresh, setFresh] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [stage, setStage] = useState<AskStage | null>(null);
  const [citation, setCitation] = useState<(Citation & { messageId: string }) | null>(null);
  const [showNav, setShowNav] = useState(false);
  const [showDocs, setShowDocs] = useState(false);
  const [dialog, confirm] = useConfirm();
  const bottom = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const handleAuth = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else throw e;
    },
    [router],
  );

  const loadDocuments = useCallback(
    () =>
      api
        .documents()
        .then((r) => setDocuments(r.documents))
        .catch(handleAuth),
    [handleAuth],
  );
  const loadConversations = useCallback(
    () =>
      api
        .conversations()
        .then((r) => setConversations(r.conversations))
        .catch(handleAuth),
    [handleAuth],
  );

  useEffect(() => {
    api
      .me()
      .then((r) => {
        setUser(r.user);
        setLlm(r.llm);
        void loadDocuments();
        void loadConversations();
      })
      .catch(handleAuth);
  }, [handleAuth, loadDocuments, loadConversations]);

  // Poll while anything is processing (faster, so progress bars feel live).
  useEffect(() => {
    if (!documents.some((d) => d.status === "processing")) return;
    const t = setInterval(loadDocuments, 800);
    return () => clearInterval(t);
  }, [documents, loadDocuments]);

  // When a version finishes processing, earlier answers that cite the replaced version must be re-flagged.
  const wasProcessing = useRef(false);
  useEffect(() => {
    const processing = documents.some((d) => d.status === "processing");
    if (wasProcessing.current && !processing && conversationId) {
      api
        .messages(conversationId)
        .then((r) => setMessages(r.messages))
        .catch(handleAuth);
    }
    wasProcessing.current = processing;
  }, [documents, conversationId, handleAuth]);

  // Drop selections for documents that disappeared.
  useEffect(() => {
    setSelected((s) => new Set([...s].filter((id) => documents.some((d) => d.id === id))));
  }, [documents]);

  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView, and an effect must return nothing or a cleanup function.
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, asking, stage]);

  // Keep the reveal "typing" in view as it grows.
  useEffect(() => {
    if (!fresh) return;
    const t = setInterval(() => {
      bottom.current?.scrollIntoView({ block: "end" });
    }, 250);
    const stop = setTimeout(() => clearInterval(t), 4000);
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
  }, [fresh]);

  // Auto-grow the question box.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [question]);

  function newChat() {
    setConversationId(undefined);
    setMessages([]);
    setCitation(null);
    setShowNav(false);
    input.current?.focus();
  }

  async function openConversation(id: string) {
    setConversationId(id);
    setFresh(null);
    setCitation(null);
    setShowNav(false);
    setMessages((await api.messages(id)).messages);
  }

  async function onDocumentsChanged() {
    await loadDocuments();
    // Deleting a document can scrub answers in the open conversation.
    if (conversationId) setMessages((await api.messages(conversationId)).messages);
  }

  async function ask(text: string) {
    const q = text.trim();
    if (!q || asking) return;
    setQuestion("");
    setAsking(true);
    setStage(null);
    setCitation(null);
    setMessages((m) => [
      ...m,
      {
        id: `tmp-${Date.now()}`,
        role: "user",
        content: q,
        citations: [],
        status: "ok",
      },
    ]);
    try {
      // Each real stage stays on screen long enough to read, even when the server moves on quickly.
      let shown = Promise.resolve();
      const onStage = (s: AskStage) => {
        shown = shown.then(() => {
          setStage(s);
          return new Promise((r) => setTimeout(r, 650));
        });
      };
      const res = await api.askStream(q, onStage, conversationId, selected.size ? [...selected] : undefined);
      await shown;
      setConversationId(res.conversationId);
      setFresh(res.message.id);
      setMessages((m) => [...m, res.message]);
      void loadConversations();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return handleAuth(err);
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setMessages((m) => [
        ...m,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: msg,
          citations: [],
          status: "error",
        },
      ]);
    } finally {
      setAsking(false);
      setStage(null);
    }
  }

  async function logout() {
    await api.logout();
    router.replace("/login");
  }

  async function deleteAccount() {
    const ok = await confirm({
      title: "Delete your account?",
      body: "This permanently deletes your account and every document, version and conversation in it. This can't be undone.",
      confirm: "Delete everything",
      danger: true,
    });
    if (!ok) return;
    await api.deleteAccount();
    router.replace("/signup");
  }

  if (!user)
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-400">
          <Sparkle className="h-5 w-5 animate-spin-slow" /> Loading your workspace…
        </div>
      </div>
    );

  const ready = documents.filter((d) => d.activeVersion !== null).length;
  const processing = documents.some((d) => d.status === "processing");
  const current = conversations.find((c) => c.id === conversationId);

  const nav = (solid = false) => (
    <nav className={`${solid ? "glass-strong" : "glass"} flex h-full flex-col overflow-hidden rounded-2xl`}>
      <div className="flex items-center justify-between p-4">
        <Logo />
        <IconButton label="Close menu" onClick={() => setShowNav(false)} className="md:hidden">
          <IconX />
        </IconButton>
      </div>
      <div className="px-3">
        <Button variant="ghost" className="w-full" onClick={newChat}>
          <IconPlus /> New chat
        </Button>
      </div>
      <p className="px-5 pb-1.5 pt-5 text-[11px] font-medium uppercase tracking-wider text-slate-500">Recent chats</p>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
        {conversations.length === 0 && <li className="px-3 py-2 text-xs text-slate-500">Your chats will appear here.</li>}
        {conversations.map((c) => (
          <li key={c.id} className="group relative flex items-center">
            <button
              onClick={() => void openConversation(c.id)}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 pr-9 text-left text-[13px] transition ${
                c.id === conversationId ? "bg-white/[0.1] text-white" : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
              }`}
            >
              <IconChat className={`h-3.5 w-3.5 shrink-0 ${c.id === conversationId ? "text-aqua-300" : "text-slate-500"}`} />
              <span className="truncate">{c.title}</span>
            </button>
            <IconButton
              label="Delete conversation"
              className="absolute right-1 h-7 w-7 opacity-0 transition hover:!text-rose-300 focus-visible:opacity-100 group-hover:opacity-100"
              onClick={async () => {
                await api.deleteConversation(c.id);
                if (c.id === conversationId) newChat();
                void loadConversations();
              }}
            >
              <IconTrash className="h-3.5 w-3.5" />
            </IconButton>
          </li>
        ))}
      </ul>
      <div className="space-y-2 border-t border-white/[0.08] p-3">
        <div className="flex items-center gap-2.5 rounded-xl px-2 py-1.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-cyan-500 text-xs font-semibold uppercase text-white">
            {user.email[0]}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-slate-200">{user.email}</p>
            <p className="truncate text-[11px] text-slate-500">{prettyModel(llm)}</p>
          </div>
          <IconButton label="Sign out" onClick={() => void logout()}>
            <IconLogout />
          </IconButton>
        </div>
        <button
          onClick={() => void deleteAccount()}
          className="w-full rounded-lg px-2 py-1 text-left text-[11px] text-slate-500 transition hover:text-rose-300"
        >
          Delete account
        </button>
      </div>
    </nav>
  );

  const docs = (solid = false) => (
    <DocumentsPanel
      solid={solid}
      documents={documents}
      selected={selected}
      onToggle={(id) =>
        setSelected((s) => {
          const n = new Set(s);
          if (n.has(id)) n.delete(id);
          else n.add(id);
          return n;
        })
      }
      onChange={() => void onDocumentsChanged()}
      onClose={() => setShowDocs(false)}
    />
  );

  return (
    <div className="grid h-screen grid-cols-1 gap-3 p-3 md:grid-cols-[264px_1fr] lg:grid-cols-[264px_1fr_340px]">
      {dialog}
      <div className="hidden min-h-0 md:block">{nav()}</div>

      {/* Chat */}
      <main className="glass flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl">
        <header className="flex items-center gap-2 border-b border-white/[0.08] px-4 py-3 sm:px-6">
          <IconButton label="Open menu" className="md:hidden" onClick={() => setShowNav(true)}>
            <IconMenu />
          </IconButton>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold text-white">{current?.title ?? "New chat"}</h1>
            <p className="truncate text-xs text-slate-400">
              {selected.size
                ? `Answering from ${selected.size} selected document${selected.size === 1 ? "" : "s"}`
                : ready
                  ? `Answering from all ${ready} ready document${ready === 1 ? "" : "s"}`
                  : "No documents ready yet"}
            </p>
          </div>
          <span className="hidden sm:block">
            <Chip tone={llm ? "indigo" : "sky"}>
              <Sparkle className="h-3 w-3" /> {prettyModel(llm)}
            </Chip>
          </span>
          <IconButton label="Open documents" className="lg:hidden" onClick={() => setShowDocs(true)}>
            <IconFolder />
          </IconButton>
        </header>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
            {messages.length === 0 && (
              <div className="mx-auto mt-[8vh] max-w-xl animate-fade-up text-center">
                <div className="glass mx-auto flex h-14 w-14 items-center justify-center rounded-2xl">
                  <Sparkle className="h-7 w-7" />
                </div>
                <h2 className="mt-5 text-3xl font-semibold tracking-tight text-white">
                  {ready ? (
                    <>
                      What would you like to <span className="text-gradient animate-gradient-text">know?</span>
                    </>
                  ) : processing ? (
                    "Reading your documents…"
                  ) : (
                    "Start by uploading a document"
                  )}
                </h2>
                <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-400">
                  {processing && !ready
                    ? "This usually takes a few seconds. You can watch the progress on each document."
                    : ready
                      ? "Ask in plain language. Every answer points to the exact document, version and page, and says so when your documents don't cover it."
                      : "Add a PDF, Word file or text note on the right. It takes a few seconds to read, then you can ask anything about it."}
                </p>
                {ready > 0 ? (
                  <div className="mt-8 grid gap-2.5 text-left sm:grid-cols-2">
                    {SUGGESTIONS.map((s, i) => (
                      <button
                        key={s}
                        onClick={() => void ask(s)}
                        style={{ animationDelay: `${120 + i * 70}ms` }}
                        className="glass group animate-fade-up rounded-xl px-4 py-3 text-left text-sm text-slate-200 transition duration-200 hover:-translate-y-0.5 hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-aqua-300/70"
                      >
                        {s}
                        <IconSend className="float-right mt-0.5 h-4 w-4 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-aqua-300" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <Button className="mt-7 lg:hidden" onClick={() => setShowDocs(true)}>
                    <IconFolder /> Open documents
                  </Button>
                )}
              </div>
            )}
            {messages.map((m) => (
              <MessageView
                key={m.id}
                message={m}
                fresh={m.id === fresh}
                activeCitation={citation?.messageId === m.id ? citation.n : null}
                onCite={(c) => setCitation({ ...c, messageId: m.id })}
              />
            ))}
            {asking && <ThinkingIndicator stage={stage} />}
            <div ref={bottom} />
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(question);
          }}
          className="px-4 pb-4 sm:px-6"
        >
          <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-white/12 bg-white/[0.05] p-2 pl-4 shadow-xl shadow-black/20 transition focus-within:border-aqua-300/50 focus-within:bg-white/[0.07] focus-within:ring-4 focus-within:ring-aqua-400/10">
            <textarea
              ref={input}
              rows={1}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void ask(question);
                }
              }}
              placeholder={ready ? "Ask about your documents…" : "Upload a document first"}
              disabled={ready === 0}
              maxLength={2000}
              aria-label="Your question"
              className="max-h-40 flex-1 resize-none bg-transparent py-2 text-[14.5px] text-white outline-none placeholder:text-slate-500 disabled:cursor-not-allowed"
            />
            <Button aria-label="Ask" disabled={asking || !question.trim()} className="h-9 w-9 shrink-0 !px-0">
              {asking ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <IconSend />}
            </Button>
          </div>
          <p className="mx-auto mt-2 max-w-3xl text-center text-[11px] text-slate-500">
            Answers come only from your documents. Click a number to see the exact passage.
          </p>
        </form>
      </main>

      <div className="hidden min-h-0 lg:block">{docs()}</div>

      {/* Small screens: panels slide in over the chat */}
      {showNav && (
        <div className="fixed inset-0 z-30 md:hidden">
          <div className="absolute inset-0 animate-fade-in bg-ink-950/60 backdrop-blur-sm" onClick={() => setShowNav(false)} />
          <div className="absolute inset-y-3 left-3 w-[280px] animate-fade-up">{nav(true)}</div>
        </div>
      )}
      {showDocs && (
        <div className="fixed inset-0 z-30 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-ink-950/60 backdrop-blur-sm" onClick={() => setShowDocs(false)} />
          <div className="absolute inset-y-3 right-3 w-[min(360px,calc(100vw-24px))] animate-slide-in">{docs(true)}</div>
        </div>
      )}

      <CitationDrawer citation={citation} onClose={() => setCitation(null)} />
    </div>
  );
}
