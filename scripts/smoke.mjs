#!/usr/bin/env node
// End-to-end smoke test against a running app (default http://localhost:3000).
// Signs up two users, uploads the sample documents, asks questions, uploads a new version,
// checks isolation and deletion. Usage: node scripts/smoke.mjs [baseUrl]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = (process.argv[2] ?? "http://localhost:3000") + "/api";
const samples = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "samples");
let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failures++;
};

function client() {
  let cookie = "";
  const call = async (p, init = {}) => {
    const res = await fetch(base + p, { ...init, headers: { ...(init.headers ?? {}), cookie } });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  const json = (method, p, data) => call(p, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  return {
    signup: (email) => json("POST", "/auth/signup", { email, password: "password123" }),
    upload: async (file, docId) => {
      const form = new FormData();
      form.append("file", new Blob([fs.readFileSync(path.join(samples, file))]), file);
      return call(docId ? `/documents/${docId}/versions` : "/documents", { method: "POST", body: form });
    },
    docs: () => call("/documents"),
    ask: (question, conversationId) => json("POST", "/chat", { question, conversationId }),
    del: (p) => call(p, { method: "DELETE" }),
    messages: (id) => call(`/conversations/${id}/messages`),
  };
}

async function waitReady(c) {
  for (let i = 0; i < 240; i++) {
    const { body } = await c.docs();
    if (body.documents.every((d) => d.status !== "processing")) return body.documents;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("timed out waiting for ingestion");
}

const stamp = Date.now();
const alice = client();
const bob = client();
check((await alice.signup(`alice+${stamp}@example.com`)).status === 201, "sign up user A");
check((await bob.signup(`bob+${stamp}@example.com`)).status === 201, "sign up user B");

const msa = (await alice.upload("acme-msa.pdf")).body.documentId;
await alice.upload("employee-handbook.docx");
let docs = await waitReady(alice);
for (const d of docs) console.log(`      ${d.name}: ${d.status}, ${d.pageCount ?? "-"} pages, ${d.chunkCount} passages${d.warnings.length ? ", warning: " + d.warnings[0] : ""}`);
check(docs.every((d) => d.status === "ready"), "PDF and DOCX ingested");
check(docs.some((d) => d.warnings.length > 0), "hidden AI-directed text in the handbook is flagged");

async function ask(c, q, conversationId) {
  const { body } = await c.ask(q, conversationId);
  const m = body.message;
  console.log(`\n  Q: ${q}\n  [${m.status}] ${m.content.replace(/\n/g, "\n      ").slice(0, 600)}`);
  for (const cit of m.citations) console.log(`      [${cit.n}] ${cit.documentName} v${cit.version}${cit.page ? ` p.${cit.page}` : ""}`);
  return body;
}

let r = await ask(alice, "How much does the Growth plan cost per month?");
check(r.message.content.includes("4,800") && r.message.citations[0]?.page === 1, "table lookup answered from page 1 with a citation");
const convo = r.conversationId;
r = await ask(alice, "What service credit applies if monthly uptime is 98.5%?", convo);
check(r.message.content.includes("25%"), "SLA table row found");
r = await ask(alice, "How many days notice is needed to terminate the agreement?", convo);
check(r.message.content.includes("60 days"), "termination clause found (v1: 60 days)");
r = await ask(alice, "What is the daily hotel expense limit?");
check(r.message.content.includes("6,000"), "DOCX table lookup");
r = await ask(alice, "Who won the 2022 football world cup?");
check(r.message.status === "not_found", "off-topic question is refused, not guessed");
r = await ask(bob, "How much does the Growth plan cost per month?");
check(r.message.status === "not_found" && r.message.citations.length === 0, "user B cannot get answers from user A's documents");
check((await bob.docs()).body.documents.length === 0, "user B sees no documents");
check((await bob.del(`/documents/${msa}`)).status === 404, "user B cannot delete user A's document");

console.log("\n  -- uploading v2 of the MSA (90 days notice, Growth now ₹5,200)");
await alice.upload("acme-msa-v2.pdf", msa);
docs = await waitReady(alice);
const v2 = docs.find((d) => d.id === msa);
check(v2.version === 2 && v2.activeVersion === 2, "v2 is active");
r = await ask(alice, "How many days notice is needed to terminate the agreement?", convo);
check(r.message.content.includes("90 days") && !r.message.content.includes("60 days"), "answers now come only from v2");
r = await ask(alice, "How much does the Growth plan cost per month?", convo);
check(r.message.content.includes("5,200") && !r.message.content.includes("4,800"), "old price is gone");
const history = (await alice.messages(convo)).body.messages;
check(history[1].citations.every((c) => c.outdated), "earlier answers are flagged as citing an older version");

console.log("\n  -- deleting the MSA");
check((await alice.del(`/documents/${msa}`)).status === 200, "delete");
const after = (await alice.messages(convo)).body.messages.filter((m) => m.role === "assistant" && m.status !== "not_found");
check(after.length > 0 && after.every((m) => m.status === "removed" && m.citations.length === 0), "answers based on the deleted document are removed");
r = await ask(alice, "How much does the Growth plan cost per month?");
check(r.message.status === "not_found", "deleted content can no longer be retrieved");

console.log(`\n${failures === 0 ? "All checks passed" : `${failures} check(s) failed`}`);
process.exit(failures ? 1 : 0);
