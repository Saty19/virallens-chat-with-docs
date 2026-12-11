import { config } from "../config.js";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface LLM {
  id: string;
  complete(system: string, messages: ChatMessage[]): Promise<string>;
}

async function post(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  opts: { timeoutMs?: number; retries?: number } = {},
) {
  // One short retry for a single-model provider. The Gemini chain passes retries: 0 so a
  // rate limit or a hung model fails fast and the next model is tried, instead of waiting
  // out the provider's retryDelay (often 30s) on a model that will not answer.
  const retries = opts.retries ?? 1;
  const timeoutMs = opts.timeoutMs ?? 20_000;
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) return (await res.json()) as any;
      const full = await res.text();
      const text = full.slice(0, 300);
      if (attempt < retries && (res.status === 429 || res.status >= 500)) {
        const hinted = /"retryDelay":\s*"(\d+(?:\.\d+)?)s"/.exec(full);
        const waitMs = res.status === 429 ? Math.min(4, hinted ? Number(hinted[1]) : 2) * 1000 : 400;
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      throw new Error(`LLM request failed (${res.status}): ${text}`);
    } catch (err) {
      const transient = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError" || err.message === "fetch failed");
      if (attempt < retries && transient) continue;
      throw err;
    }
  }
}

function openaiModels() {
  const listed = config.OPENAI_FALLBACK_MODELS.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set([config.OPENAI_MODEL, ...listed])];
}

function openaiCanSkip(err: Error) {
  const msg = `${err.name} ${err.message}`;
  if (/\(401\)|\(403\)/.test(msg)) return false;
  return /\(400\)|\(404\)|\(408\)|\(429\)|\(500\)|\(502\)|\(503\)|\(504\)|TimeoutError|AbortError|timed out|aborted|fetch failed|Connect Timeout|empty model|Provider returned|rate.limit/i.test(msg);
}

/** OpenAI and every OpenAI-compatible API (Groq, OpenRouter, Together, xAI, Ollama...) via OPENAI_BASE_URL. */
function openai(): LLM {
  const models = openaiModels();
  let preferred = 0;
  const openrouter = config.OPENAI_BASE_URL.includes("openrouter.ai");
  return {
    get id() {
      return `openai:${models[preferred]}`;
    },
    async complete(system, messages) {
      const headers: Record<string, string> = { authorization: `Bearer ${config.OPENAI_API_KEY}` };
      if (openrouter) {
        headers["http-referer"] = "http://localhost:3000";
        headers["x-title"] = "DocChat";
      }
      const order = [preferred, ...models.map((_, i) => i).filter((i) => i !== preferred)];
      let last: Error | undefined;
      for (const index of order) {
        const model = models[index];
        try {
          const json = await post(
            `${config.OPENAI_BASE_URL}/chat/completions`,
            headers,
            {
              model,
              temperature: 0,
              max_tokens: 400,
              messages: [{ role: "system", content: system }, ...messages],
            },
            { timeoutMs: 20_000, retries: 0 },
          );
          // Some free models put the whole reply in a reasoning field and leave content empty.
          const text = String(json.choices?.[0]?.message?.content ?? "").trim();
          if (!text) throw new Error(`empty model response from ${model}`);
          preferred = index;
          return text;
        } catch (err) {
          last = err instanceof Error ? err : new Error(String(err));
          if (!openaiCanSkip(last)) throw last;
        }
      }
      throw last ?? new Error("No model responded");
    },
  };
}

function anthropic(): LLM {
  return {
    id: `anthropic:${config.ANTHROPIC_MODEL}`,
    async complete(system, messages) {
      const json = await post(
        "https://api.anthropic.com/v1/messages",
        { "x-api-key": config.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
        { model: config.ANTHROPIC_MODEL, max_tokens: 1200, temperature: 0, system, messages },
      );
      return (json.content ?? []).map((c: { text?: string }) => c.text ?? "").join("");
    },
  };
}

function geminiModels() {
  const listed = config.GEMINI_FALLBACK_MODELS.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set([config.GEMINI_MODEL, ...listed])];
}

function geminiBody(system: string, messages: ChatMessage[], thinking: boolean) {
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
    generationConfig: {
      temperature: 0,
      // Enough for a short cited answer. A tiny cap lets reasoning tokens eat the answer
      // and return an empty or cut-off sentence.
      maxOutputTokens: 512,
      ...(thinking && config.GEMINI_THINKING_BUDGET !== undefined && { thinkingConfig: { thinkingBudget: config.GEMINI_THINKING_BUDGET } }),
    },
  };
}

function geminiText(json: { candidates?: { content?: { parts?: { thought?: boolean; text?: string }[] } }[] }) {
  return (json.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => !p.thought)
    .map((p) => p.text ?? "")
    .join("")
    .trim();
}

function geminiCanSkip(err: Error) {
  const msg = `${err.name} ${err.message}`;
  return /\(404\)|\(429\)|\(500\)|\(503\)|\(504\)|no longer available|not found|RESOURCE_EXHAUSTED|UNAVAILABLE|TimeoutError|AbortError|timed out|aborted|empty Gemini/i.test(
    msg,
  );
}

function gemini(): LLM {
  const models = geminiModels();
  // Start on the model that last returned text, so a quota-blocked primary is not paid for on every question.
  let preferred = 0;
  return {
    get id() {
      return `gemini:${models[preferred]}`;
    },
    async complete(system, messages) {
      const order = [preferred, ...models.map((_, i) => i).filter((i) => i !== preferred)];
      let last: Error | undefined;
      for (const index of order) {
        const model = models[index];
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
        const headers = { "x-goog-api-key": config.GEMINI_API_KEY! };
        try {
          let json = await post(url, headers, geminiBody(system, messages, true), { timeoutMs: 12_000, retries: 0 });
          let text = geminiText(json);
          if (!text && config.GEMINI_THINKING_BUDGET !== undefined) {
            json = await post(url, headers, geminiBody(system, messages, false), { timeoutMs: 12_000, retries: 0 });
            text = geminiText(json);
          }
          if (!text) throw new Error(`empty Gemini response from ${model}`);
          preferred = index;
          return text;
        } catch (err) {
          last = err instanceof Error ? err : new Error(String(err));
          // A thinking budget some models reject is a bad request, not a dead model. Retry once without it.
          if (/\(400\)/i.test(last.message) && config.GEMINI_THINKING_BUDGET !== undefined) {
            try {
              const json = await post(url, headers, geminiBody(system, messages, false), { timeoutMs: 12_000, retries: 0 });
              const text = geminiText(json);
              if (text) {
                preferred = index;
                return text;
              }
              last = new Error(`empty Gemini response from ${model}`);
            } catch (again) {
              last = again instanceof Error ? again : new Error(String(again));
            }
          }
          if (!geminiCanSkip(last)) throw last;
        }
      }
      throw last ?? new Error("No Gemini model responded");
    },
  };
}

/** Returns null when no model is configured; the app then runs in extractive (quote-only) mode. */
export function createLLM(): LLM | null {
  const p = config.LLM_PROVIDER;
  if (p === "none") return null;
  if (p === "openai" || (p === "auto" && config.OPENAI_API_KEY)) return config.OPENAI_API_KEY || config.OPENAI_BASE_URL.includes("localhost") ? openai() : null;
  if (p === "anthropic" || (p === "auto" && config.ANTHROPIC_API_KEY)) return config.ANTHROPIC_API_KEY ? anthropic() : null;
  if (p === "gemini" || (p === "auto" && config.GEMINI_API_KEY)) return config.GEMINI_API_KEY ? gemini() : null;
  return null;
}

