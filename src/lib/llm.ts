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

/** Ask for a JSON object; tolerant of code fences / prose around it. */
export async function llmJson<T>(system: string, user: string, maxTokens = 1200): Promise<T> {
  const res = await llm().chat.completions.create({
    model: MODEL,
    max_tokens: maxTokens,
    temperature: 0.2,
    messages: [
      { role: "system", content: system + "\nRespond with a single JSON object only. No markdown, no prose." },
      { role: "user", content: user },
    ],
  });
  const text = res.choices[0]?.message?.content ?? "";
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("LLM did not return JSON");
  return JSON.parse(text.slice(start, end + 1)) as T;
}
