import "server-only";
import OpenAI from "openai";

/** Divyam is an OpenAI-compatible LLM router; we talk to it with the official OpenAI SDK. */
export const MODEL = process.env.DIVYAM_MODEL || "divyam-as/claude-opus-5-5";

export function hasLlm() {
  return !!process.env.DIVYAM_API_KEY;
}

let _client: OpenAI | null = null;
export function llm() {
  const apiKey = process.env.DIVYAM_API_KEY;
  if (!apiKey) throw new Error("DIVYAM_API_KEY is not set in .env.local");
  _client ??= new OpenAI({
    apiKey,
    baseURL: process.env.DIVYAM_BASE_URL || "https://api.preview.divyam.ai/v1",
    timeout: 90_000,
    maxRetries: 1,
  });
  return _client;
}

/** Ask for a JSON object; tolerant of code fences / prose around it, retries once on bad output. */
export async function llmJson<T>(system: string, user: string, maxTokens = 4000): Promise<T> {
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await llm().chat.completions.create({
      model: MODEL,
      max_tokens: maxTokens,
      temperature: 0.2,
      messages: [
        { role: "system", content: system + "\nRespond with a single JSON object only. No markdown, no prose." },
        { role: "user", content: user },
        ...(attempt > 0 ? [{ role: "user" as const, content: "Return ONLY the JSON object, starting with { and ending with }." }] : []),
      ],
    });
    const text = res.choices[0]?.message?.content ?? "";
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    try {
      if (start < 0 || end < start) throw new Error("no JSON object found");
      return JSON.parse(text.slice(start, end + 1)) as T;
    } catch (e) {
      lastErr = new Error(`LLM did not return valid JSON (${(e as Error).message}; finish=${res.choices[0]?.finish_reason}; got ${text.length} chars: ${JSON.stringify(text.slice(0, 160))})`);
      console.error("[llmJson]", lastErr.message);
    }
  }
  throw lastErr!;
}
