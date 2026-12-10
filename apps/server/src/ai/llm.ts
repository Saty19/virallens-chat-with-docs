import { config } from "../config.js";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface LLM {
  id: string;
  complete(system: string, messages: ChatMessage[]): Promise<string>;
}

async function post(url: string, headers: Record<string, string>, body: unknown) {
  // Retry timeouts, rate limits and 5xx a couple of times: hosted models fail transiently,
  // and free tiers allow only a handful of requests per minute (the 429 says how long to wait).
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(45_000),
      });
      if (res.ok) return (await res.json()) as any;
      const full = await res.text();
      const text = full.slice(0, 300);
      if (attempt < 3 && (res.status === 429 || res.status >= 500)) {
        const hinted = /"retryDelay":\s*"(\d+(?:\.\d+)?)s"/.exec(full);
        const waitMs = res.status === 429 ? Math.min(30, hinted ? Number(hinted[1]) + 1 : 5) * 1000 : 1000;
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      throw new Error(`LLM request failed (${res.status}): ${text}`);
    } catch (err) {
      const transient = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError" || err.message === "fetch failed");
      if (attempt < 3 && transient) continue;
      throw err;
    }
  }
}

/** OpenAI and every OpenAI-compatible API (Groq, OpenRouter, Together, xAI, Ollama...) via OPENAI_BASE_URL. */
function openai(): LLM {
  return {
    id: `openai:${config.OPENAI_MODEL}`,
    async complete(system, messages) {
      const json = await post(
        `${config.OPENAI_BASE_URL}/chat/completions`,
        { authorization: `Bearer ${config.OPENAI_API_KEY}` },
        { model: config.OPENAI_MODEL, temperature: 0, messages: [{ role: "system", content: system }, ...messages] },
      );
      return json.choices?.[0]?.message?.content ?? "";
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

function gemini(): LLM {
  return {
    id: `gemini:${config.GEMINI_MODEL}`,
    async complete(system, messages) {
      const json = await post(
        `https://generativelanguage.googleapis.com/v1beta/models/${config.GEMINI_MODEL}:generateContent`,
        { "x-goog-api-key": config.GEMINI_API_KEY! },
        {
          systemInstruction: { parts: [{ text: system }] },
          contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
          generationConfig: {
            temperature: 0,
            ...(config.GEMINI_THINKING_BUDGET !== undefined && { thinkingConfig: { thinkingBudget: config.GEMINI_THINKING_BUDGET } }),
          },
        },
      );
      return (json.candidates?.[0]?.content?.parts ?? [])
        .filter((p: { thought?: boolean }) => !p.thought) // skip reasoning parts
        .map((p: { text?: string }) => p.text ?? "")
        .join("");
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
