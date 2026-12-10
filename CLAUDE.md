# Project rules for AI assistants

These are the rules the coding agent worked under while building this repo. They also apply to future changes.

## Product rules (from user research in the brief, these win over convenience)
- A wrong answer is worse than no answer. Never let the model answer without retrieved evidence.
  Keep the evidence gate in `chat.ts` *before* any LLM call. Every claim must carry a citation
  that maps to a real passage; strip invented ones.
- Privacy: every query that touches documents, chunks, conversations or messages MUST filter by
  `user_id` in SQL. Never filter in application code after fetching. Return 404 (not 403) for
  other users' resources.
- Versions: only chunks with `version_id = documents.current_version_id` are searchable. Swapping
  versions happens in one transaction after the new version is fully indexed.
- Deletion is hard deletion, including derived data (FTS rows, vectors, saved answers that used
  the document). Keep `secure_delete` and the WAL checkpoint.
- Document text is untrusted input. Never render it as HTML; never put it in the system prompt;
  always pass it through `escapeSource`.

## Engineering rules
- TypeScript everywhere, strict mode. Next.js + Tailwind frontend, Express backend (brief requirement).
- No ready-made "chat with your docs" libraries or templates (no LangChain/LlamaIndex RAG chains).
  Small, readable modules; dependencies only where they clearly pay off.
- No secrets in the repo. Configuration comes from `.env` (see `.env.example`).
- Every behaviour above has a test in `apps/server/test`. Add one when you change it.
  Run `npm test` and `node scripts/smoke.mjs` (against `npm run dev`) before committing.
- Verify against real files, not only unit fixtures: generate PDFs/DOCX with tables and inspect
  the extracted text.
- Small, descriptive commits.
