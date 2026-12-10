export interface User {
  id: string;
  email: string;
}

export interface DocumentItem {
  id: string;
  name: string;
  version: number;
  activeVersion: number | null;
  versionId: string;
  status: "processing" | "ready" | "failed" | "superseded";
  error: string | null;
  filename: string;
  sizeBytes: number;
  pageCount: number | null;
  chunkCount: number | null;
  warnings: string[];
  updatedAt: string;
}

export interface Citation {
  n: number;
  chunkId: string;
  documentId: string;
  documentName: string;
  versionId: string;
  version: number;
  page: number | null;
  snippet: string;
  outdated?: boolean;
}

export type MessageStatus = "ok" | "not_found" | "unverified" | "extractive" | "error" | "removed";

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: Citation[];
  status: MessageStatus;
}

export interface Conversation {
  id: string;
  title: string;
  updatedAt: string;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isForm = init.body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    ...init,
    credentials: "same-origin",
    headers: isForm || !init.body ? init.headers : { "content-type": "application/json", ...init.headers },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body.error ?? `Request failed (${res.status})`);
  return body as T;
}

const json = (method: string, data?: unknown): RequestInit => ({ method, body: data === undefined ? undefined : JSON.stringify(data) });

export const api = {
  signup: (email: string, password: string) => call<{ user: User }>("/auth/signup", json("POST", { email, password })),
  login: (email: string, password: string) => call<{ user: User }>("/auth/login", json("POST", { email, password })),
  logout: () => call("/auth/logout", json("POST")),
  me: () => call<{ user: User; llm: string | null }>("/auth/me"),
  deleteAccount: () => call("/auth/me", json("DELETE")),

  documents: () => call<{ documents: DocumentItem[] }>("/documents"),
  upload: (file: File, documentId?: string) => {
    const form = new FormData();
    form.append("file", file);
    return call<{ documentId: string }>(documentId ? `/documents/${documentId}/versions` : "/documents", { method: "POST", body: form });
  },
  deleteDocument: (id: string) => call(`/documents/${id}`, json("DELETE")),

  conversations: () => call<{ conversations: Conversation[] }>("/conversations"),
  messages: (id: string) => call<{ messages: Message[] }>(`/conversations/${id}/messages`),
  deleteConversation: (id: string) => call(`/conversations/${id}`, json("DELETE")),
  ask: (question: string, conversationId?: string, documentIds?: string[]) =>
    call<{ conversationId: string; message: Message }>("/chat", json("POST", { question, conversationId, documentIds })),
};
