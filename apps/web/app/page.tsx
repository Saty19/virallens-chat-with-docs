"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { MessageView } from "@/components/MessageView";
import { api, ApiError, type Conversation, type DocumentItem, type Message, type User } from "@/lib/api";

export default function Home() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [llm, setLlm] = useState<string | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const handleAuth = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else throw e;
    },
    [router],
  );

  const loadDocuments = useCallback(() => api.documents().then((r) => setDocuments(r.documents)).catch(handleAuth), [handleAuth]);
  const loadConversations = useCallback(() => api.conversations().then((r) => setConversations(r.conversations)).catch(handleAuth), [handleAuth]);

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

  // Poll while anything is processing.
  useEffect(() => {
    if (!documents.some((d) => d.status === "processing")) return;
    const t = setInterval(loadDocuments, 1500);
    return () => clearInterval(t);
  }, [documents, loadDocuments]);

  // When a version finishes processing, earlier answers that cite the replaced version must be re-flagged.
  const wasProcessing = useRef(false);
  useEffect(() => {
    const processing = documents.some((d) => d.status === "processing");
    if (wasProcessing.current && !processing && conversationId) {
      api.messages(conversationId).then((r) => setMessages(r.messages)).catch(handleAuth);
    }
    wasProcessing.current = processing;
  }, [documents, conversationId, handleAuth]);

  // Drop selections for documents that disappeared.
  useEffect(() => {
    setSelected((s) => new Set([...s].filter((id) => documents.some((d) => d.id === id))));
  }, [documents]);

  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView, and an effect must return nothing or a cleanup function.
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, asking]);

  async function openConversation(id: string) {
    setConversationId(id);
    setMessages((await api.messages(id)).messages);
  }

  async function onDocumentsChanged() {
    await loadDocuments();
    // Deleting a document can scrub answers in the open conversation.
    if (conversationId) setMessages((await api.messages(conversationId)).messages);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q || asking) return;
    setQuestion("");
    setAsking(true);
    setMessages((m) => [...m, { id: `tmp-${Date.now()}`, role: "user", content: q, citations: [], status: "ok" }]);
    try {
      const res = await api.ask(q, conversationId, selected.size ? [...selected] : undefined);
      setConversationId(res.conversationId);
      setMessages((m) => [...m, res.message]);
      void loadConversations();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setMessages((m) => [...m, { id: `err-${Date.now()}`, role: "assistant", content: msg, citations: [], status: "error" }]);
    } finally {
      setAsking(false);
    }
  }

  async function logout() {
    await api.logout();
    router.replace("/login");
  }

  async function deleteAccount() {
    if (!window.confirm("Delete your account and every document, version and conversation in it? This cannot be undone.")) return;
    await api.deleteAccount();
    router.replace("/signup");
  }

  if (!user) return <div className="p-8 text-sm text-slate-500">Loading…</div>;

  const ready = documents.filter((d) => d.activeVersion !== null).length;

  return (
    <div className="grid h-screen grid-cols-[240px_1fr_320px]">
      {/* Conversations */}
      <nav className="flex flex-col border-r border-slate-200 bg-white">
        <div className="border-b border-slate-200 p-4">
          <p className="text-base font-semibold">DocChat</p>
          <p className="truncate text-xs text-slate-500">{user.email}</p>
        </div>
        <div className="p-3">
          <button
            onClick={() => {
              setConversationId(undefined);
              setMessages([]);
            }}
            className="w-full rounded-lg border border-slate-300 py-2 text-sm hover:bg-slate-50"
          >
            + New chat
          </button>
        </div>
        <ul className="flex-1 space-y-1 overflow-y-auto px-3">
          {conversations.map((c) => (
            <li key={c.id} className="group flex items-center">
              <button
                onClick={() => void openConversation(c.id)}
                className={`flex-1 truncate rounded px-2 py-1.5 text-left text-sm ${c.id === conversationId ? "bg-indigo-50 text-indigo-700" : "hover:bg-slate-50"}`}
              >
                {c.title}
              </button>
              <button
                title="Delete conversation"
                className="px-1 text-slate-300 opacity-0 hover:text-red-600 group-hover:opacity-100"
                onClick={async () => {
                  await api.deleteConversation(c.id);
                  if (c.id === conversationId) {
                    setConversationId(undefined);
                    setMessages([]);
                  }
                  void loadConversations();
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <div className="space-y-1 border-t border-slate-200 p-3 text-xs">
          <p className="text-slate-500">Model: {llm ?? "none (quotes only)"}</p>
          <button onClick={() => void logout()} className="block text-slate-600 hover:underline">
            Sign out
          </button>
          <button onClick={() => void deleteAccount()} className="block text-red-600 hover:underline">
            Delete account
          </button>
        </div>
      </nav>

      {/* Chat */}
      <main className="flex min-w-0 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {messages.length === 0 && (
            <div className="mx-auto mt-20 max-w-md text-center text-sm text-slate-500">
              <p className="mb-2 text-lg font-medium text-slate-700">Ask your documents</p>
              {ready === 0 ? (
                <p>Upload a document on the right to get started.</p>
              ) : (
                <p>
                  Ask a question in plain language. Answers cite the exact document, version and page they came from, and say so when the
                  answer isn&apos;t in your documents.
                </p>
              )}
            </div>
          )}
          {messages.map((m) => (
            <MessageView key={m.id} message={m} />
          ))}
          {asking && <p className="text-sm text-slate-400">Searching your documents…</p>}
          <div ref={bottom} />
        </div>
        <form onSubmit={submit} className="border-t border-slate-200 bg-white p-4">
          <div className="flex gap-2">
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={ready ? "Ask a question about your documents…" : "Upload a document first"}
              disabled={ready === 0}
              maxLength={2000}
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
            />
            <button
              disabled={asking || !question.trim()}
              className="rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              Ask
            </button>
          </div>
        </form>
      </main>

      <DocumentsPanel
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
    </div>
  );
}
