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
  /** While processing: "reading" | "indexing" | "finishing", with 0..1 progress. */
  stage: string | null;
  progress: number;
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

/** What the server is doing while it answers; streamed so the UI can show real progress. */
export type AskStage = { stage: "searching" } | { stage: "reading"; passages: number; documents: number } | { stage: "writing" };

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

const json = (method: string, data?: unknown): RequestInit => ({
  method,
  body: data === undefined ? undefined : JSON.stringify(data),
});

export const api = {
  signup: (email: string, password: string) => call<{ user: User }>("/auth/signup", json("POST", { email, password })),
  login: (email: string, password: string) => call<{ user: User }>("/auth/login", json("POST", { email, password })),
  logout: () => call("/auth/logout", json("POST")),
  me: () => call<{ user: User; llm: string | null }>("/auth/me"),
  deleteAccount: () => call("/auth/me", json("DELETE")),

  documents: () => call<{ documents: DocumentItem[] }>("/documents"),
  /** Uses XHR (not fetch) so we can report upload progress. */
  upload: (file: File, documentId?: string, onProgress?: (fraction: number) => void) =>
    new Promise<{ documentId: string }>((resolve, reject) => {
      const form = new FormData();
      form.append("file", file);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `/api${documentId ? `/documents/${documentId}/versions` : "/documents"}`);
      xhr.withCredentials = true;
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
      xhr.onload = () => {
        let body: { error?: string; documentId?: string } = {};
        try {
          body = JSON.parse(xhr.responseText);
        } catch {}
        if (xhr.status >= 200 && xhr.status < 300) resolve(body as { documentId: string });
        else reject(new ApiError(xhr.status, body.error ?? `Upload failed (${xhr.status})`));
      };
      xhr.onerror = () => reject(new ApiError(0, "Network error while uploading"));
      xhr.send(form);
    }),
  deleteDocument: (id: string) => call(`/documents/${id}`, json("DELETE")),

  conversations: () => call<{ conversations: Conversation[] }>("/conversations"),
  messages: (id: string) => call<{ messages: Message[] }>(`/conversations/${id}/messages`),
  deleteConversation: (id: string) => call(`/conversations/${id}`, json("DELETE")),
  /** Asks a question and reports each stage as it happens (NDJSON stream). */
  askStream: async (question: string, onStage: (s: AskStage) => void, conversationId?: string, documentIds?: string[]) => {
    const res = await fetch("/api/chat/stream", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question, conversationId, documentIds }),
    });
    if (!res.ok || !res.body) {
      const body = await res.json().catch(() => ({}));
      throw new ApiError(res.status, body.error ?? `Request failed (${res.status})`);
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (value) buffer += value;
      let nl: number;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.type === "stage") onStage(event as AskStage);
        else if (event.type === "done") return event as { conversationId: string; message: Message };
        else if (event.type === "error") throw new ApiError(500, event.error);
      }
      if (done) throw new ApiError(500, "The answer stream ended early");
    }
  },
  ask: (question: string, conversationId?: string, documentIds?: string[]) =>
    call<{ conversationId: string; message: Message }>("/chat", json("POST", { question, conversationId, documentIds })),
};
