"use client";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Profile } from "@/lib/types";

type ToolEvent = { id: string; name: string; args: Record<string, unknown>; ok?: boolean; ms?: number };
type Turn = { role: "user" | "assistant"; content: string; tools?: ToolEvent[]; error?: string; pending?: boolean };

const SUGGESTIONS = [
  "Which of my skills are most in demand right now, and which are rising?",
  "What should I learn next to reach 40 LPA in backend roles in Bangalore?",
  "Which companies hiring for my stack actually reply to applicants?",
  "Compare Golang vs Python backend jobs: count, pay and competition.",
];

export function AgentChat({ profile, enabled }: { profile: Profile | null; enabled: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (turns.length) endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [turns]);

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    const history = [...turns.filter((t) => !t.pending && !t.error), { role: "user" as const, content: q }];
    setTurns([...history, { role: "assistant", content: "", tools: [], pending: true }]);
    setInput("");
    setBusy(true);
    const update = (fn: (t: Turn) => Turn) => setTurns((ts) => [...ts.slice(0, -1), fn(ts[ts.length - 1])]);
    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: history.map(({ role, content }) => ({ role, content })), profile }),
      });
      if (!res.body) throw new Error("No response stream");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const chunks = buf.split("\n\n");
        buf = chunks.pop() ?? "";
        for (const c of chunks) {
          const ev = c.match(/^event: (.+)$/m)?.[1];
          const data = JSON.parse(c.match(/^data: (.+)$/m)?.[1] ?? "{}");
          if (ev === "tool") update((t) => ({ ...t, tools: [...(t.tools ?? []), data] }));
          else if (ev === "tool_done")
            update((t) => ({ ...t, tools: t.tools?.map((x) => (x.id === data.id ? { ...x, ok: data.ok, ms: data.ms } : x)) }));
          else if (ev === "answer") update((t) => ({ ...t, content: data.text, pending: false }));
          else if (ev === "error") update((t) => ({ ...t, error: data.message, pending: false }));
        }
      }
      update((t) => ({ ...t, pending: false }));
    } catch (e) {
      update((t) => ({ ...t, error: (e as Error).message, pending: false }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="scroll-thin flex-1 space-y-3 overflow-y-auto pr-1">
        {turns.length === 0 && (
          <div className="space-y-2">
            <p className="text-sm text-muted">
              Ask anything about the job market. The agent queries live data (it can even write SQL) and shows its work.
            </p>
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                disabled={!enabled || busy}
                onClick={() => ask(s)}
                className="block w-full rounded-lg border border-line bg-panel-2 px-3 py-2 text-left text-sm hover:border-accent disabled:opacity-50"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {turns.map((t, i) =>
          t.role === "user" ? (
            <div key={i} className="ml-8 rounded-xl bg-accent/15 px-3 py-2 text-sm rise">
              {t.content}
            </div>
          ) : (
            <div key={i} className="space-y-2 rise">
              {t.tools && t.tools.length > 0 && (
                <div className="space-y-1">
                  {t.tools.map((x) => (
                    <div key={x.id} className="flex items-center gap-2 rounded-md border border-line bg-panel-2 px-2 py-1 font-mono text-[11px]">
                      <span className={x.ok === undefined ? "animate-pulse text-warn" : x.ok ? "text-good" : "text-bad"}>●</span>
                      <span className="text-accent">{x.name}</span>
                      <span className="truncate text-muted">{JSON.stringify(x.args)}</span>
                      {x.ms != null && <span className="ml-auto shrink-0 text-muted">{x.ms}ms</span>}
                    </div>
                  ))}
                </div>
              )}
              {t.pending && <div className="skeleton h-10" />}
              {t.content && (
                <div className="prose-chat text-sm leading-relaxed">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{t.content}</ReactMarkdown>
                </div>
              )}
              {t.error && <p className="rounded-md border border-bad/40 bg-bad/10 px-2 py-1 text-sm text-bad">{t.error}</p>}
            </div>
          ),
        )}
        <div ref={endRef} />
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={!enabled}
          placeholder={enabled ? "Ask about jobs, skills, pay…" : "Add DIVYAM_API_KEY to enable the agent"}
          className="flex-1 rounded-lg border border-line bg-panel-2 px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-50"
          aria-label="Ask the FairShot agent"
        />
        <button disabled={!enabled || busy || !input.trim()} className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-on-accent disabled:opacity-40">
          {busy ? "…" : "Ask"}
        </button>
      </form>
    </div>
  );
}
