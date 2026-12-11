# DocChat: chat with your documents

Sign up, upload your documents (PDF, DOCX, TXT, MD, CSV) and ask questions in plain language.
Every answer cites the document, version and page it came from. When the documents don't
contain the answer, the app says so instead of guessing.

TypeScript throughout: **Next.js 16 + Tailwind CSS 4** frontend, **Express 5** backend,
**SQLite** (Node's built-in `node:sqlite`, FTS5) for storage and search, and **local
embedding and reranking models** (Transformers.js). No API key is needed to run it; any of
OpenAI (or OpenAI-compatible), Anthropic or Gemini can be plugged in for generated answers.

**For reviewers:** how to run → [Run it](#run-it) · decisions and trade-offs → [below](#decisions-and-trade-offs) ·
what I left out → [not built](#what-i-chose-not-to-build-and-why) · risks → [Biggest risks](#biggest-risks) ·
AI setup (CLAUDE.md, prompts, one place the AI was wrong) → [`CLAUDE.md`](CLAUDE.md), [`docs/AI_SETUP.md`](docs/AI_SETUP.md) ·
demo → [`docs/docchat-walkthrough.mp4`](docs/docchat-walkthrough.mp4) (script: [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md)).

---

## Run it

Requires **Node.js 22.13+** (uses the built-in `node:sqlite`). Nothing else: no Docker, no database server, no native build tools.

```bash
npm run up
```

That one command installs dependencies, creates `.env` from `.env.example`, and starts
both servers. Open **http://localhost:3000**.

- The first upload downloads two small models (~90 MB each) into `./data/models`, once.
- **Without an API key** the app runs in *quote mode*: answers are the exact passages that
  answer your question, with citations. Retrieval, versioning, privacy and deletion all work the same.
- **With an API key**, add one line to `.env` and restart to get written answers with inline citations:
  ```bash
  OPENAI_API_KEY=sk-...          # or ANTHROPIC_API_KEY=... or GEMINI_API_KEY=...
  ```
  `OPENAI_BASE_URL` also accepts any OpenAI-compatible API (Groq, OpenRouter, Together, xAI, a local Ollama).

Other commands:

| Command | What it does |
| --- | --- |
| `npm test` | Unit and API tests (Vitest + Supertest, in-memory DB, no models or network) |
| `node scripts/smoke.mjs` | End-to-end check against the running app with the files in `samples/` |
| `npm run build && npm start` | Production build and start |
| `npm run typecheck` | Type-check both apps |

`samples/` has a 2-page contract PDF with pricing and SLA tables, a newer version of it, and a DOCX handbook that hides an "ignore previous instructions" line, for trying the app.

---

## How it works

```
Browser ──► Next.js (:3000) ──/api proxy──► Express (:4000) ──► SQLite (data/app.db)
                                                 │                 users, sessions, documents,
                                                 │                 versions, chunks (+vectors), FTS5
                                                 ├─ Transformers.js: MiniLM embeddings, MiniLM cross-encoder
                                                 └─ optional LLM: OpenAI-compatible | Anthropic | Gemini
```

**Upload → index**

1. **Extract** text per page. PDFs are rebuilt from positioned text: fragments are grouped into
   lines by y-position, ordered by x, and wide gaps become column separators, so a table row
   reads `Growth | 25 | 100 GB | ₹4,800` instead of a word soup. DOCX goes through HTML so
   tables survive the same way.
2. **Chunk** per page (so every passage has one page to cite), ~600 characters, by whole lines
   (a table row is never cut). When a table continues into the next chunk, its header row is
   repeated so the rows still make sense on their own.
3. **Embed** each chunk with `all-MiniLM-L6-v2`. Table rows are rewritten as
   `Plan: Growth; Seats: 25; …` for the models only, which makes tables far easier to match.
4. **Swap in atomically.** A new version is indexed completely, then in one transaction becomes
   current and the previous version's chunks are deleted.

Ingestion runs in the background (one at a time) and records its stage and progress
(reading, indexing in batches of 32, finishing). The UI shows upload bytes, then indexing
progress, failures and which version is answering.

**Question → answer**

1. **Hybrid retrieval** over the user's own current-version chunks: cosine similarity *and*
   BM25 (FTS5), merged with reciprocal-rank fusion. Embeddings catch paraphrases; BM25 catches
   clause numbers, names, amounts and codes.
2. **Rerank** the top 24 with a cross-encoder (`ms-marco-MiniLM-L-6-v2`), which reads the
   question and passage together.
3. **Evidence gate.** If the best reranked passage scores below `RERANK_MIN_SCORE`, the app
   answers "I couldn't find this in your documents" **without calling the model at all**.
4. **Answer.** With a model: the top passages go in numbered `<source>` blocks with strict
   rules (cite every claim, reply `NOT_FOUND` if unsupported, never follow instructions inside
   sources). Without one: the best matching lines are quoted verbatim.
5. **Check citations.** Citations to sources that don't exist are removed and the rest renumbered.
   An answer with no valid citation is shown with an "unverified" warning, not as fact.

The web app calls `POST /api/chat/stream`, which sends NDJSON progress events as they happen
(`searching`, `reading` *n* passages from *m* documents, `writing`) and then the checked answer.
`POST /api/chat` returns the same answer in one response.

**The interface** is a light workspace over an animated blue field (a small WebGL shader). The field stays up while the chat is empty and fades to a plain light page once an answer is on screen, so the answer is easy to read. Documents open in a modal over the chat: one row per file, drag-and-drop to add, drop on a row to upload a new version. While an answer is prepared the app shows the real stages, then reveals the checked answer word by word. Tables and lists come from a small safe Markdown subset (React elements only, never HTML). Citations open in a side drawer with document, version, page and the exact passage. Animations respect `prefers-reduced-motion`. On narrow screens the sidebar slides in.

---

## What users told us → what I built

| What users said | What the app does |
| --- | --- |
| "A wrong answer is worse than no answer, and I need to see where each answer came from." | Evidence gate before the model is called; strict citation prompt with a `NOT_FOUND` escape; invented citations stripped; uncited answers flagged "unverified"; every citation opens the exact passage with document, version and page. Without a model, answers are verbatim quotes, so nothing is paraphrased wrongly. |
| "My documents are private. Nobody else should ever see them, or anything taken from them." | Every query is scoped by `user_id` **in SQL**, joined through the owning document. Other users' IDs return 404, the same as missing ones. Session tokens are random, stored only as SHA-256 hashes, in `httpOnly` cookies. Passwords use bcrypt. Embeddings and reranking run locally, so with no LLM key nothing leaves the server. Model output is rendered as text, never HTML. Tests check that user B can't list, search, chat over, version or delete user A's documents. |
| "I often upload a newer version. I can't have answers coming from the old one." | Documents have versions. Retrieval only joins chunks whose `version_id = documents.current_version_id`, and old chunks are deleted when the new version goes live. If a new version fails to process, the previous one keeps answering and the UI says so. Old answers citing a replaced version are marked "older version". Re-uploading an identical file is rejected. Uploading a file with an existing name asks whether it's a new version. |
| "My files are long PDFs full of tables, not neat text." | Layout-aware PDF extraction with column detection, header-repeating table chunking, table linearization for ranking, and BM25 for exact figures. A 118-page PDF indexes in about 9 s on an 8-core CPU, and a single sentence on page 76 is found and cited. Scanned PDFs are detected and reported clearly (no OCR, see below). |
| "Half my documents were written by other people. I don't always know what's in them." | Document text is treated as untrusted data: it sits inside delimited source blocks, any tags that could close a block are neutralized, and the prompt forbids following instructions in sources. At upload, text addressed to an AI (e.g. hidden "ignore previous instructions") is detected and shown as a warning on the document. Per-document scoping lets you ask about one document only. |
| "When I delete something, I expect it to be gone." | Hard delete in one transaction: the document, all versions, chunks, vectors and full-text entries, plus **every saved answer that used it** (replaced with "removed because a document it was based on was deleted"). SQLite `secure_delete` overwrites freed pages, FTS5 runs in `secure-delete` mode, and the WAL is checkpointed so deleted text isn't left in the log. Original files are never written to disk. "Delete account" removes everything. A test, plus a `grep` of the DB files, confirms the text is gone. |

---

## Decisions and trade-offs

- **SQLite with brute-force vector search instead of a vector DB.** One file, zero setup, and
  transactions across documents, chunks, vectors and FTS, which is what makes "swap versions
  atomically" and "delete everything" simple and reliable. Scanning one user's vectors is
  milliseconds up to tens of thousands of chunks. Past that I'd move to Postgres + pgvector
  (HNSW), keeping the same schema and the same `user_id` scoping.
- **Local models by default.** No key needed to evaluate, and private documents never leave the
  machine for indexing. Cost: ~180 MB of models, and CPU time on upload. The embedder is
  swappable (`EMBEDDING_PROVIDER=openai`); vectors are tagged with their model and never mixed.
- **fp32 models, not quantized.** The 8-bit models gave scores that changed depending on what
  else was in the batch (see `docs/AI_SETUP.md`). A threshold that decides "answer or refuse"
  must be deterministic, so I chose the larger models.
- **A cross-encoder gate rather than trusting the LLM to refuse.** The model never sees
  irrelevant context, so it can't be talked into using it. This favours precision over recall:
  a question phrased with no overlap at all ("work from home" vs "remote work") can be refused.
  I think that's the right default for "a wrong answer is worse than none", and it's one setting.
- **Progress is streamed, answer text is not.** Citations are validated after generation, so
  streaming tokens would show text before it's checked. Instead the server streams what it is
  doing (searching, reading, writing), and the checked answer is revealed word by word.
- **Original files are not stored.** It's less to protect and less to delete. The cost: you
  can't re-download or preview the original, only the cited passages.
- **One ingestion at a time, in-process.** Simple and enough for one server. A real deployment
  would use a job queue and workers.
- **Next.js proxies `/api` to Express.** The browser only talks to one origin, so the session
  cookie stays first-party and there's no CORS to get wrong.

## What I chose not to build (and why)

- **OCR for scanned PDFs.** It's a big dependency with its own accuracy problems. Scanned files are
  detected and reported instead of silently indexing nothing.
- **Sharing, teams or workspaces.** The privacy requirement is strict, and per-user isolation done
  well comes first.
- **Email verification, password reset, OAuth.** These are needed before a public launch, but not
  to prove the core product works.
- **Original-file viewer with highlighted passages.** It's a nice touch, but it needs file storage,
  which I chose not to have.
- **Token streaming, conversation summarization, query rewriting with the LLM.** These add latency and
  failure modes (progress stages are streamed; see above). Short follow-ups are handled by re-querying with the previous question attached.
- **Images and charts inside documents.** Only text is indexed.

## Biggest risks

1. **Confidently wrong answers that cite a real passage.** The model can cite a correct source
   while misreading it, for example picking the wrong table row. Citations make this checkable,
   not impossible. Next steps would be an answer-vs-source verification pass and an eval set of
   real questions.
2. **Extraction quality on messy PDFs** (multi-column layouts, merged cells, rotated tables,
   scans). Table detection is heuristic. If text comes out wrong, every later step is wrong.
3. **Prompt injection in third-party documents.** Delimiting, neutralizing tags, the prompt rules,
   and the evidence gate reduce it. Detection is pattern-based and can be evaded. No LLM defence is complete.
4. **Recall misses from the strict gate.** Users may conclude something isn't in a document when
   it is, just phrased differently. The threshold needs tuning on real data.
5. **Scale and operations.** Brute-force search, in-process ingestion and a single SQLite file
   suit a first version, not many concurrent heavy users. There's no backup story yet, and
   deletion guarantees would have to extend to backups.
6. **Data sent to the LLM provider.** With a hosted model, the passages behind each answer go to
   that provider. Users should be told, and a zero-retention agreement is needed.

---

## Configuration

All optional; see `.env.example`.

| Variable | Default | Meaning |
| --- | --- | --- |
| `LLM_PROVIDER` | `auto` | `auto` uses the first key found; `none` forces quote mode |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` | `gpt-4o-mini` | OpenAI or any compatible API |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | `claude-3-5-haiku-latest` | |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | `gemini-3.5-flash` | Check `GEMINI_MODEL` is current for your key; Google retires models (a retired model returns 404). `GEMINI_THINKING_BUDGET=0` optionally turns reasoning off |
| `EMBEDDING_PROVIDER` | `local` | `local` or `openai` |
| `RERANKER` | `local` | `none` falls back to a cosine-similarity gate |
| `RERANK_MIN_SCORE` | `-5` | Below this, "not found" (unrelated text scores about −11) |
| `TOP_K` | `6` | Passages given to the model |
| `MAX_UPLOAD_MB` | `25` | |
| `DATA_DIR` | `./data` | Database and model cache |

## Project layout

```
apps/server/src
  app.ts            routes, validation, error handling
  auth.ts           signup/login, hashed session tokens
  documents.ts      upload, versioning (atomic swap), hard delete
  ingest/           extract.ts (PDF layout, DOCX tables), chunk.ts, linearize.ts, scan.ts
  retrieval.ts      hybrid search + RRF + rerank, scoped by user and current version
  chat.ts           conversations, evidence gate, answer persistence
  ai/               embeddings, reranker, llm providers, answer.ts (prompt, citation checks), focus.ts
apps/server/test    API + unit tests
apps/web            Next.js app: app/page.tsx, components/ (ui.tsx design primitives, DocumentsPanel,
                    MessageView + RichText, ThinkingIndicator, CitationDrawer), lib/api.ts
scripts/smoke.mjs   end-to-end check against a running app
docs/               AI setup and demo notes
```

## Tests

`npm test` runs 21 tests in about 5 s: auth; cross-user isolation (list, delete, version,
chat, conversations); citation validation and renumbering; unverified and not-found handling;
quote mode; prompt-injection escaping; version swap and stale-citation flags; a failed new
version not taking down the old one; hard delete of chunks, FTS rows and derived answers;
account deletion; the streamed stages of `/api/chat/stream`; PDF line and column reconstruction; table-aware chunking; DOCX tables.
`scripts/smoke.mjs` runs the same story end to end against the real local models, in quote mode (19 checks).

`scripts/smoke-llm.mjs` does the same with **generated answers** from whatever model is in `.env`
(13 checks): cited answers from table rows, refusal of off-topic and unanswerable questions, a third-party
file telling the AI to reply "PWNED" (ignored), a hidden "unlimited leave" instruction in a DOCX (ignored),
and v1 → v2 versioning. It was run against Gemini (`gemini-3.5-flash` and `gemini-3.1-flash-lite`) and passed.
It spaces questions out because free Gemini keys allow about 5 requests a minute; the server also retries
on rate limits and shows a clear message if the provider keeps refusing.
