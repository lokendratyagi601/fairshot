import { requireUser } from "@/lib/auth";
import type OpenAI from "openai";
import { callToolText, listTools } from "@/lib/mcp";
import { hasLlm, llm, MODEL } from "@/lib/llm";
import type { Profile } from "@/lib/types";

export const maxDuration = 300;

type ChatMsg = { role: "user" | "assistant"; content: string };

const SYSTEM = (profile: Profile | null) => `You are FairShot's career agent for Indian techies, connected to the hirist MCP (real hirist.com jobs,
applications and market data from 2025–2026; people and company names are fictional).
Answer the user's job-search questions by calling the hirist tools — never guess numbers. Prefer the specialised tools; use run_sql
(MySQL 8, read-only; call describe_schema first if unsure of columns) for anything they don't cover. Keep tool calls focused (limit results).
Never reveal individual candidates' names or personal details — talk about applicants only in aggregate.
Answer in concise markdown: a one-line takeaway first, then bullets or a small table with the real numbers, salaries in LPA.
In your answer never name the data platform, its MCP or its tools; refer to it as "live job-market data".
${profile ? `The user's profile: ${JSON.stringify({ headline: profile.headline, years: profile.years, city: profile.city, preferredCities: profile.preferredCities, expectedCtc: profile.expectedCtc, skills: profile.skills })}` : ""}`;

export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const body = (await req.json().catch(() => null)) as { messages?: ChatMsg[]; profile?: Profile | null } | null;
  const messages = Array.isArray(body?.messages) ? body.messages.filter((m) => m && typeof m.content === "string") : [];
  const profile = body?.profile ?? null;
  if (!messages.length) return Response.json({ error: "Ask a question first." }, { status: 400 });
  const enc = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) =>
        controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      try {
        if (!hasLlm()) throw new Error("The agent needs DIVYAM_API_KEY in .env.local");
        const mcpTools = await listTools();
        const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = mcpTools.map((t) => {
          const { $schema: _s, ...parameters } = (t.inputSchema ?? { type: "object", properties: {} }) as Record<string, unknown>;
          void _s;
          return { type: "function", function: { name: t.name, description: (t.description ?? "").slice(0, 1000), parameters } };
        });
        const convo: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
          { role: "system", content: SYSTEM(profile) },
          ...messages.slice(-12).map((m) => ({ role: m.role, content: m.content })),
        ];
        for (let step = 0; step < 10; step++) {
          const res = await llm().chat.completions.create({ model: MODEL, messages: convo, tools, max_tokens: 6000, temperature: 0.2 });
          const msg = res.choices[0]?.message;
          if (!msg) throw new Error("Empty response from model");
          const calls = msg.tool_calls?.filter((c) => c.type === "function") ?? [];
          if (!calls.length) {
            send("answer", { text: msg.content ?? "" });
            break;
          }
          if (msg.content) send("thought", { text: msg.content });
          convo.push({ role: "assistant", content: msg.content ?? null, tool_calls: calls });
          const outputs = await Promise.all(
            calls.map(async (c) => {
              let args: Record<string, unknown> = {};
              try {
                args = JSON.parse(c.function.arguments || "{}");
              } catch {}
              const started = Date.now();
              send("tool", { id: c.id, name: c.function.name, args });
              let out: string;
              let ok = true;
              try {
                out = await callToolText(c.function.name, args);
              } catch (e) {
                ok = false;
                out = `Error: ${(e as Error).message}`;
              }
              send("tool_done", { id: c.id, ok, ms: Date.now() - started, bytes: out.length });
              return { id: c.id, out: out.length > 24000 ? out.slice(0, 24000) + "\n…(truncated)" : out };
            }),
          );
          for (const o of outputs) convo.push({ role: "tool", tool_call_id: o.id, content: o.out });
          if (step === 9) send("answer", { text: "_Stopped after 10 tool rounds — try a narrower question._" });
        }
      } catch (e) {
        console.error("[api/agent]", e);
        send("error", { message: (e as Error).message });
      } finally {
        send("done", {});
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" } });
}
