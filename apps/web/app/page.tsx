"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { CitationDrawer } from "@/components/CitationDrawer";
import { ComposerAura } from "@/components/ComposerAura";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { MessageView } from "@/components/MessageView";
import { GeneratingCanvas, PremiumLoader, ThinkingIndicator } from "@/components/ThinkingIndicator";
import {
  Button,
  IconButton,
  IconChat,
  IconEdit,
  IconFolder,
  IconLogout,
  IconMenu,
  IconPlus,
  IconSend,
  IconSettings,
  IconTrash,
  IconX,
  Logo,
  useConfirm,
} from "@/components/ui";
import { api, ApiError, type AskStage, type Citation, type Conversation, type DocumentItem, type Message, type User } from "@/lib/api";

const SUGGESTIONS = [
  "What are the payment terms?",
  "What are the pricing plans?",
  "How can this agreement be terminated?",
  "What is the annual leave policy?",
];

function prettyModel(llm: string | null) {
  if (!llm) return "Quotes only";
  const raw = llm.replace(/^(openai|gemini|anthropic):/, "");
  const id = (raw.includes("/") ? raw.split("/").pop() : raw) ?? raw;
  return id
    .replace(/:free$/i, "")
    .split(/[-_]/)
    .filter(Boolean)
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
  const [docsOpen, setDocsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [dialog, confirm] = useConfirm();
  const scroller = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (!documents.some((d) => d.status === "processing")) return;
    const t = setInterval(loadDocuments, 800);
    return () => clearInterval(t);
  }, [documents, loadDocuments]);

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

  useEffect(() => {
    setSelected((s) => new Set([...s].filter((id) => documents.some((d) => d.id === id))));
  }, [documents]);

  const pinToLatest = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, []);

  useLayoutEffect(() => {
    pinToLatest();
  }, [messages, asking, stage, pinToLatest]);

  useEffect(() => {
    const el = scroller.current;
    if (!el || (!asking && !fresh)) return;
    const target = el.firstElementChild ?? el;
    const ro = new ResizeObserver(() => {
      el.scrollTop = el.scrollHeight;
    });
    ro.observe(target);
    return () => ro.disconnect();
  }, [asking, fresh]);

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
    setDocsOpen(false);
    setShowNav(false);
    input.current?.focus();
  }

  async function openConversation(id: string) {
    setConversationId(id);
    setFresh(null);
    setCitation(null);
    setDocsOpen(false);
    setShowNav(false);
    setMessages((await api.messages(id)).messages);
  }

  async function onDocumentsChanged() {
    await loadDocuments();
    if (conversationId) setMessages((await api.messages(conversationId)).messages);
  }

  async function ask(text: string) {
    const q = text.trim();
    if (!q || asking) return;
    setDocsOpen(false);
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
      <div className="flex h-screen w-full items-center justify-center">
        <PremiumLoader text="Loading your workspace" />
      </div>
    );

  const ready = documents.filter((d) => d.activeVersion !== null).length;
  const processing = documents.some((d) => d.status === "processing");
  const emptyChat = messages.length === 0 && !asking;
  const firstAsk = asking && messages.filter((m) => m.role === "assistant").length === 0;
  const light = messages.some((m) => m.role === "assistant");

  const navItem = (active: boolean, onClick: () => void, icon: ReactNode, label: string) => (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-full px-3 py-2.5 text-left text-sm transition ${
        active ? "bg-hover text-ink" : "text-ink hover:bg-hover/70"
      }`}
    >
      {icon}
      {label}
    </button>
  );

  const nav = (
    <nav className="flex h-full flex-col bg-white/80 text-ink backdrop-blur-xl">
      <div className="flex items-center justify-between px-4 py-4">
        <Logo />
        <IconButton label="Close menu" onClick={() => setShowNav(false)} className="md:hidden">
          <IconX />
        </IconButton>
      </div>
      <div className="space-y-0.5 px-3">
        {navItem(emptyChat && !docsOpen, newChat, <IconEdit className="h-4 w-4" />, "New chat")}
        {navItem(docsOpen, () => {
          setDocsOpen(true);
          setShowNav(false);
        }, <IconFolder className="h-4 w-4" />, "Documents")}
      </div>
      <p className="px-6 pb-1.5 pt-6 text-[11px] font-medium uppercase tracking-wider text-subtle">All</p>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
        {conversations.length === 0 && <li className="px-4 py-2 text-xs text-subtle">Your chats will appear here.</li>}
        {conversations.map((c) => (
          <li key={c.id} className="group relative flex items-center">
            <button
              onClick={() => void openConversation(c.id)}
              className={`flex w-full items-center gap-2.5 rounded-full px-3 py-2 pr-9 text-left text-[13px] transition ${
                c.id === conversationId && !docsOpen ? "bg-hover text-ink" : "text-muted hover:bg-hover hover:text-ink"
              }`}
            >
              <IconChat className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{c.title}</span>
            </button>
            <IconButton
              label="Delete conversation"
              className="absolute right-1 h-7 w-7 opacity-0 transition hover:!text-danger focus-visible:opacity-100 group-hover:opacity-100"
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
      <div className="relative p-3">
        <button
          onClick={() => setAccountOpen((o) => !o)}
          className="flex w-full items-center gap-2.5 rounded-full px-2 py-1.5 text-left hover:bg-hover"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-semibold uppercase text-white">
            {user.email[0]}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-ink">{user.email}</p>
            <p className="truncate text-[11px] text-subtle">{prettyModel(llm)}</p>
          </div>
          <IconSettings className="h-4 w-4 text-subtle" />
        </button>
        {accountOpen && (
          <div className="panel absolute bottom-16 left-3 right-3 z-20 overflow-hidden rounded-2xl py-1">
            <button onClick={() => void logout()} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-hover">
              <IconLogout className="h-4 w-4" /> Sign out
            </button>
            <button onClick={() => void deleteAccount()} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-danger hover:bg-red-50">
              Delete account
            </button>
          </div>
        )}
      </div>
    </nav>
  );

  const openDocs = () => {
    setDocsOpen(true);
    setShowNav(false);
  };

  const composer = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void ask(question);
      }}
      className="pointer-events-none absolute inset-x-0 bottom-0 z-10 animate-fade-up px-6 pb-8 [animation-delay:180ms]"
    >
      <div className="pointer-events-auto relative mx-auto max-w-[760px] overflow-visible">
        {emptyChat && ready > 0 && (
          <div className="relative z-20 mb-3 flex justify-center">
            <Button type="button" variant="pill" size="sm" onClick={openDocs}>
              Explore
            </Button>
          </div>
        )}
        <div className="relative overflow-visible">
          <ComposerAura active={!question.trim() && !asking} />
          <div
            className={`relative z-10 flex items-end gap-1 rounded-full bg-surface px-2 py-1.5 ${
              question.trim() || asking ? "border border-line" : "border-0"
            }`}
          >
          <IconButton
            type="button"
            label="Open documents"
            className="h-10 w-10"
            onClick={openDocs}
          >
            <IconPlus className="h-5 w-5" />
          </IconButton>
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
            placeholder={ready ? "Ask about your documents" : "Upload a document first"}
            disabled={ready === 0}
            maxLength={2000}
            aria-label="Your question"
            className="max-h-40 flex-1 resize-none bg-transparent py-2.5 text-[15px] text-ink outline-none placeholder:text-subtle disabled:cursor-not-allowed"
          />
          <button
            type="submit"
            aria-label="Ask"
            disabled={asking || !question.trim()}
            className={`mb-0.5 mr-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${
              question.trim() && !asking ? "bg-brand text-white hover:bg-brand-hover" : "bg-[#1f1f1f] text-white opacity-40"
            }`}
          >
            {asking ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <IconSend className="h-5 w-5" />}
          </button>
          </div>
        </div>
        <div className="relative z-20 mt-3 flex items-center justify-center gap-1">
          <button
            type="button"
            onClick={() => setDocsOpen(false)}
            className={`rounded-full px-4 py-1.5 text-sm ${
              !docsOpen
                ? light
                  ? "bg-hover font-medium text-ink"
                  : "bg-white/20 font-medium text-white"
                : light
                  ? "text-muted hover:bg-hover"
                  : "text-white/70 hover:bg-white/10"
            }`}
          >
            Chat
          </button>
          <button
            type="button"
            onClick={openDocs}
            className={`rounded-full px-4 py-1.5 text-sm ${
              docsOpen
                ? light
                  ? "bg-hover font-medium text-ink"
                  : "bg-white/20 font-medium text-white"
                : light
                  ? "text-muted hover:bg-hover"
                  : "text-white/70 hover:bg-white/10"
            }`}
          >
            Documents
          </button>
        </div>
      </div>
    </form>
  );

  return (
    <div className="relative flex h-screen animate-fade-in overflow-visible bg-transparent">
      {dialog}
      <div
        className={`pointer-events-none absolute inset-0 z-[1] bg-[#f8f9fa] transition-opacity duration-1000 ease-out ${light ? "opacity-100" : "opacity-0"}`}
      />
      <div className="relative z-10 hidden w-[268px] shrink-0 animate-fade-up md:block">{nav}</div>

      <main className="relative z-10 flex min-h-0 min-w-0 flex-1 flex-col overflow-visible">
        <header className="flex items-center gap-2 px-3 py-2 md:hidden">
          <IconButton label="Open menu" onClick={() => setShowNav(true)}>
            <IconMenu />
          </IconButton>
          <Logo compact />
        </header>

        {firstAsk ? (
          <GeneratingCanvas stage={stage} />
        ) : (
          <div key={conversationId ?? "new"} ref={scroller} className="flex-1 overflow-y-auto">
            <div className="mx-auto max-w-3xl space-y-8 px-4 pb-44 pt-8 sm:px-6">
              {emptyChat && (
                <div className="mx-auto mt-[12vh] max-w-xl text-center">
                  <h1 className="animate-fade-up text-[40px] font-medium leading-tight tracking-tight text-white sm:text-[44px]">
                    {ready ? "Ask your documents" : processing ? "Reading your documents" : "Start by uploading a document"}
                  </h1>
                  <p className="mx-auto mt-3 max-w-md animate-fade-up text-[15px] leading-relaxed text-white/75 [animation-delay:90ms]">
                    {processing && !ready
                      ? "This usually takes a few seconds. You can watch the progress on each document."
                      : ready
                        ? "New look, organised workspace. Ask in plain language — every answer cites the source."
                        : "Add a PDF, Word file or text note. It takes a few seconds to read, then you can ask anything about it."}
                  </p>
                  {ready > 0 ? (
                    <div className="mt-8 flex flex-wrap justify-center gap-2">
                      {SUGGESTIONS.map((s, i) => (
                        <button
                          key={s}
                          onClick={() => void ask(s)}
                          style={{ animationDelay: `${160 + i * 70}ms` }}
                          className="animate-fade-up rounded-full border border-line bg-white px-4 py-2 text-sm text-ink transition hover:bg-hover"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <Button className="mt-7 animate-fade-up [animation-delay:160ms]" onClick={openDocs}>
                      <IconFolder /> Open documents
                    </Button>
                  )}
                </div>
              )}
              {messages.map((m) => (
                <MessageView
                  key={m.id}
                  message={m}
                  light={light}
                  fresh={m.id === fresh}
                  activeCitation={citation?.messageId === m.id ? citation.n : null}
                  onCite={(c) => setCitation({ ...c, messageId: m.id })}
                />
              ))}
              {asking && !firstAsk && <ThinkingIndicator stage={stage} light={light} />}
            </div>
          </div>
        )}

        {composer}
      </main>

      {showNav && (
        <div className="fixed inset-0 z-30 md:hidden">
          <div className="absolute inset-0 animate-fade-in bg-ink/20" onClick={() => setShowNav(false)} />
          <div className="absolute inset-y-0 left-0 w-[280px] animate-fade-up bg-surface shadow-xl">{nav}</div>
        </div>
      )}

      <DocumentsPanel
        open={docsOpen}
        onOpen={() => setDocsOpen(true)}
        onClose={() => setDocsOpen(false)}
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
      />
      <CitationDrawer citation={citation} onClose={() => setCitation(null)} />
    </div>
  );
}
