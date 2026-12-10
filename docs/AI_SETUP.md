# AI setup

## Tools
The app was built with an AI coding agent working in a terminal on a Linux machine. It wrote the
code, ran the tests and the app, and checked results. The agent worked from:

- the brief (`ViralLens Take-Home: Chat With Your Documents`), given verbatim;
- the rules in [`CLAUDE.md`](../CLAUDE.md);
- this main instruction (paraphrased): *"Build the first version you would actually ship, from
  scratch, in TypeScript with Next.js + Tailwind and Express. Treat each user quote in the brief
  as a requirement. Write production-quality code, tests, a README with decisions, trade-offs,
  what was left out and the biggest risks. Make it run locally with one command, with no API key
  required, and verify it end to end."*

The prompts the app itself uses at runtime are in
[`apps/server/src/ai/answer.ts`](../apps/server/src/ai/answer.ts) (`SYSTEM_PROMPT` and `buildContext`).

## Where the AI was wrong, and how it was caught

**1. Quantized models made the "not found" decision non-deterministic.**
The first version loaded the embedding and reranking models in 8-bit (`dtype: "q8"`), a common
default because they're smaller and faster. While tuning the evidence threshold, the same
question against the same passage scored −4.58 in one run and +4.48 in another, so a passage
flipped between "answer" and "refuse". The cause: the quantized ONNX models quantize
activations dynamically per batch, so a passage's score depended on which other passages were in
the batch with it. The AI had treated q8 as a free speed-up. It was caught by running the same
debug query several times and seeing the scores change. Switching to fp32 made scores identical
across runs. For a threshold that decides whether to answer, determinism matters more than size.

**2. Table extraction looked fine in the unit test and was wrong on a real PDF.**
The first PDF layout code put a column separator only for gaps wider than 1.5× the font size.
The hand-written unit fixture passed. On a real LibreOffice-generated contract, half the columns
merged (`Business 100 | 1 TB`, `Seats Storage`). Looking at the raw pdf.js output showed that
pdf.js already merges words into runs, so any gap between runs on a line is a layout break.
The threshold became 0.4×. The same check found DOCX table cells being split across lines,
because mammoth wraps cell text in `<p>`. Both are now covered by tests.

**3. The chunker put a table's header in front of the paragraph that introduces the table.**
The "repeat the header in the next chunk" logic recorded the header *before* deciding to flush.
When the header row itself triggered the flush, the next chunk started with the header,
followed by the intro text and then the header again. This was caught by reading the chunks
produced for the sample contract (`Monthly uptime | Service credit…` followed by
`2. Service levels`). A regression test fails on the old code and passes on the fix.

**4. A React effect crashed the chat in current Chrome.**
`useEffect(() => bottom.current?.scrollIntoView(...))` returns whatever `scrollIntoView`
returns, which is now a Promise in Chrome. React then throws `destroy is not a function` as soon
as the first answer arrives. Type-checking and the API tests couldn't see it. It was caught by
driving the real UI in headless Chrome, which stopped responding after the first question.

**5. The logo vanished on phones because of a shared SVG id.**
In the UI redesign the AI drew the sparkle logo as an SVG with `<linearGradient id="spark">`.
The logo appears several times on the page, so the id was duplicated. On narrow screens the
first copy sits inside the hidden sidebar, and every other copy that pointed at `url(#spark)`
rendered as nothing. It looked fine on desktop. It was caught in a 390 px screenshot of the
chat, where the answer avatar was an empty circle; each instance now gets its own id from `useId()`.
