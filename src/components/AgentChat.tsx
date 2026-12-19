"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, RotateCcw, Sparkles } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Profile } from "@/lib/types";

type ToolEvent = { id: string; name: string; args: Record<string, unknown>; ok?: boolean; ms?: number };
type Turn = { role: "user" | "assistant"; content: string; tools?: ToolEvent[]; error?: string; pending?: boolean };

const SUGGESTIONS = [
  "Which of my skills are most in demand right now?",
  "Which companies hiring for my stack actually reply?",
  "What should I learn next to earn more?",
];

export function AgentChat({ profile, enabled, open = true }: { profile: Profile | null; enabled: boolean; open?: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // put the cursor in the box when the window opens (not on touch screens, where it would pop the keyboard)
  useEffect(() => {
    if (open && matchMedia("(hover: hover)").matches) inputRef.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (turns.length) endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [turns]);

  function retry() {
    const lastUser = [...turns].reverse().find((t) => t.role === "user");
    if (!lastUser || busy) return;
    // drop the failed exchange, then ask again with the same history
    const idx = turns.lastIndexOf(lastUser);
    ask(lastUser.content, turns.slice(0, idx));
  }

  async function ask(q: string, base: Turn[] = turns) {
    if (!q.trim() || busy) return;
    const history = [...base.filter((t) => !t.pending && !t.error), { role: "user" as const, content: q }];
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
      if (res.status === 401) window.dispatchEvent(new Event("fairshot:unauthorized"));
      if (!res.ok || !res.body) throw new Error(res.status === 401 ? "Please sign in again." : `The assistant is unavailable right now (HTTP ${res.status}).`);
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

  const lastFailed = turns.length > 0 && !!turns[turns.length - 1].error;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {turns.length === 0 && (
          <div className="space-y-3">
            <div className="flex gap-2.5">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <p className="rounded-2xl rounded-tl-sm bg-panel-2 px-3 py-2 text-sm">
                Hi! Ask me about jobs, skills, pay or companies. I look up live market data and show my work.
              </p>
            </div>
            <div className="space-y-1.5 pl-9">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  disabled={!enabled || busy}
                  onClick={() => ask(s)}
                  className="block w-full rounded-xl border border-line px-3 py-2 text-left text-[13px] transition hover:border-accent hover:bg-accent/5 disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) =>
          t.role === "user" ? (
            <div key={i} className="flex justify-end rise">
              <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-accent px-3 py-2 text-sm text-on-accent">{t.content}</div>
            </div>
          ) : (
            <div key={i} className="flex gap-2.5 rise">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1 space-y-2">
                {t.tools && t.tools.length > 0 && (
                  <details className="rounded-xl border border-line bg-panel-2/60 px-2 py-1 text-[11px]" open={t.pending}>
                    <summary className="select-none text-muted">
                      {t.pending ? "Looking up live data…" : `Used ${t.tools.length} data ${t.tools.length === 1 ? "lookup" : "lookups"}`}
                    </summary>
                    <div className="mt-1 space-y-1">
                      {t.tools.map((x) => (
                        <div key={x.id} className="flex items-center gap-2 font-mono">
                          <span className={x.ok === undefined ? "animate-pulse text-warn" : x.ok ? "text-good" : "text-bad"}>●</span>
                          <span className="text-accent">{x.name}</span>
                          <span className="truncate text-muted">{JSON.stringify(x.args)}</span>
                          {x.ms != null && <span className="ml-auto shrink-0 text-muted">{x.ms}ms</span>}
                        </div>
                      ))}
                    </div>
                  </details>
                )}
                {t.pending && !t.content && (
                  <div className="inline-flex items-center gap-1 rounded-2xl rounded-tl-sm bg-panel-2 px-3 py-2.5" aria-label="FairShot is typing">
                    {[0, 1, 2].map((d) => (
                      <span key={d} className="typing-dot h-1.5 w-1.5 rounded-full bg-muted" style={{ animationDelay: `${d * 150}ms` }} />
                    ))}
                  </div>
                )}
                {t.content && (
                  <div className="prose-chat rounded-2xl rounded-tl-sm bg-panel-2 px-3 py-2 text-sm leading-relaxed">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{t.content}</ReactMarkdown>
                  </div>
                )}
                {t.error && (
                  <div className="flex items-center gap-2 rounded-xl border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad">
                    <span className="flex-1">{t.error}</span>
                    {lastFailed && i === turns.length - 1 && (
                      <button onClick={retry} className="inline-flex items-center gap-1 rounded-lg border border-bad/40 px-2 py-0.5 text-xs hover:bg-bad/10">
                        <RotateCcw className="h-3 w-3" /> Retry
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ),
        )}
        <div ref={endRef} />
      </div>
      <form
        className="border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
      >
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-panel-2 p-1.5 pl-3 focus-within:border-accent">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends, Shift+Enter adds a new line
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                ask(input);
              }
            }}
            rows={1}
            disabled={!enabled}
            placeholder={enabled ? "Ask about jobs, skills, pay…" : "The assistant is offline (no AI key configured)"}
            className="max-h-28 min-h-[36px] flex-1 resize-none bg-transparent py-2 text-sm outline-none disabled:opacity-50"
            aria-label="Message FairShot AI"
          />
          <button
            type="submit"
            disabled={!enabled || busy || !input.trim()}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent text-on-accent transition hover:brightness-110 disabled:opacity-40"
            aria-label="Send"
            title="Send (Enter)"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
