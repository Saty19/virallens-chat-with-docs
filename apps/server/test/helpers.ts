import request from "supertest";
import { hashEmbedder } from "../src/ai/embeddings.js";
import type { LLM } from "../src/ai/llm.js";
import { createApp } from "../src/app.js";
import type { AppContext } from "../src/context.js";
import { openDb } from "../src/db.js";

export function makeCtx(llm: LLM | null = null): AppContext {
  return { db: openDb(":memory:"), embedder: hashEmbedder(), llm, reranker: null };
}

export async function signup(app: ReturnType<typeof createApp>, email: string) {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/signup").send({ email, password: "correct-horse-1" });
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

/** Upload a text file and wait until it is indexed. */
export async function upload(agent: request.Agent, name: string, text: string, documentId?: string) {
  const url = documentId ? `/api/documents/${documentId}/versions` : "/api/documents";
  const res = await agent.post(url).attach("file", Buffer.from(text), name);
  if (res.status !== 202) throw new Error(`upload failed: ${res.status} ${JSON.stringify(res.body)}`);
  for (let i = 0; i < 100; i++) {
    const list = await agent.get("/api/documents");
    const doc = list.body.documents.find((d: any) => d.id === res.body.documentId);
    if (doc && doc.status !== "processing") return doc;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("ingestion timed out");
}

/** A fake model that answers with whatever it is told to, and records what it saw. */
export function stubLLM(reply: (prompt: string) => string): LLM & { prompts: string[] } {
  const prompts: string[] = [];
  return {
    id: "stub",
    prompts,
    async complete(_system, messages) {
      const prompt = messages[messages.length - 1].content;
      prompts.push(prompt);
      return reply(prompt);
    },
  };
}
