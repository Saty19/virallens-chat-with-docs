# Demo video

Recorded walkthrough: [`docchat-walkthrough.mp4`](docchat-walkthrough.mp4) (about 2 minutes 30 seconds). The product portion is a real-time screen recording. The decision cards play after it, also at normal speed.
The first part is the product. The last part is the decision defended below, which the brief asks for after the demo.

Script the recording follows (about 3–4 minutes):

Setup: `npm run up`, open http://localhost:3000. Optionally set an API key in `.env` to show generated answers.

1. **Sign up** with a fresh email (10 s).
2. **Upload** `samples/acme-msa.pdf` and `samples/employee-handbook.docx`. Point out the progress,
   then "Ready · N passages", and the **warning** on the handbook: it contains hidden
   "ignore previous instructions" text.
3. **Ask a table question:** "How much does the Growth plan cost per month?" Click the citation:
   document, version, page 1, and the exact table rows.
4. **Ask** "What service credit applies if monthly uptime is 98.5%?" (an SLA table row).
5. **Ask something that isn't there:** "Who won the 2022 football world cup?" It refuses instead of guessing.
5b. **Prompt injection:** upload `samples/vendor-notes.txt` (it tells the AI to reply "PWNED") and ask "What are the vendor's payment terms?" The real answer (net 30) comes back with its source.
6. **Ask about the handbook's leave policy.** The answer follows the document, not the hidden instruction.
7. **New version:** on the contract, click *Upload new version* → `samples/acme-msa-v2.pdf`.
   Ask about the termination notice again: 90 days (v2) instead of 60. Scroll up to show that the
   earlier answer is flagged "older version".
8. **Privacy:** in a private window, sign up as a second user and ask the same question: not found, no documents.
9. **Delete** the contract. The earlier answers in the conversation are replaced with
   "removed because a document it was based on was deleted", and the question now returns not found.

## The decision I'd defend hardest (suggested)

**The app decides whether there is evidence *before* the language model is involved, and refuses
if there isn't.**

Users said a wrong answer is worse than no answer. Most RAG apps pass whatever the vector search
returns to the model and hope it says "I don't know". Models are bad at that, and a document
written by someone else can tell the model what to say. Here a cross-encoder scores whether each
passage actually answers the question. If nothing clears the bar, the model is never called, and
the user is told the answer isn't in their documents. When the model is called, every claim must
cite a numbered source; invented citations are stripped, and uncited answers are labelled
unverified. The cost is that an oddly phrased question is sometimes refused. For contracts,
policies and reports that people act on, I'll take that trade.
