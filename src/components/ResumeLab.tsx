"use client";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, Copy, Download, FileText, Info, Loader2, Printer, Sparkles, Wand2, X } from "lucide-react";
import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { MatchedJob, Profile } from "@/lib/types";
import { Bar, Ring, scoreColor } from "./ui";

type Part = { key: string; label: string; weight: number; value: number; note: string; ai?: boolean };
type Analysis = {
  score: number;
  parts: Part[];
  measures: { words: number; bullets: number; quantified: number; sections: { key: string; label: string; present: boolean; core: boolean }[] };
  market: { skill: string; jobs: number; youHave: boolean }[];
  sections: { key: string; label: string; score: number; issue: string; fix: string }[];
  bulletFixes: { before: string; after: string; why: string }[];
  headline: string;
  ai: boolean;
};
type Rewrite = { markdown: string; after: Analysis; placeholders: number };

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok || data.error) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data as T;
}

const jobSkillsOf = (jobs: MatchedJob[]) => jobs.slice(0, 20).map((j) => j.skills.split(",").map((s) => s.trim()).filter(Boolean));

export function ResumeLab({ profile, text, jobs, targetTitle }: { profile: Profile; text: string; jobs: MatchedJob[]; targetTitle?: string }) {
  const [a, setA] = useState<Analysis | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [rw, setRw] = useState<Rewrite | null>(null);
  const [rwBusy, setRwBusy] = useState(false);
  const [view, setView] = useState<"after" | "compare">("after");

  useEffect(() => {
    let alive = true;
    post<Analysis>("/api/resume/analyze", { text, profile, jobSkills: jobSkillsOf(jobs) })
      .then((r) => alive && setA(r))
      .catch((e) => alive && setErr((e as Error).message));
    return () => {
      alive = false;
    };
    // analyse once per résumé
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  async function improve() {
    if (!a) return;
    setRwBusy(true);
    setErr(null);
    try {
      setRw(await post<Rewrite>("/api/resume/rewrite", { text, profile, analysis: a, jobSkills: jobSkillsOf(jobs), targetTitle }));
      setTimeout(() => document.getElementById("rewrite")?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setRwBusy(false);
    }
  }

  if (err && !a)
    return <p className="mx-auto max-w-2xl rounded-2xl border border-bad/40 bg-bad/10 p-4 text-sm text-bad">{err}</p>;
  if (!a)
    return (
      <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-[320px_1fr]">
        <div className="skeleton h-72 rounded-3xl" />
        <div className="space-y-4">
          <div className="skeleton h-32 rounded-3xl" />
          <div className="skeleton h-36 rounded-3xl" />
        </div>
        <p className="text-center text-xs text-muted md:col-span-2">Measuring structure, impact and language, and checking your skills against what your hirist matches ask for…</p>
      </div>
    );

  const marketMax = Math.max(1, ...a.market.map((m) => m.jobs));
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="grid gap-4 md:grid-cols-[320px_1fr]">
        {/* Score */}
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="relative overflow-hidden rounded-3xl border border-line bg-panel p-6">
          <div className="pointer-events-none absolute -left-16 -top-16 h-52 w-52 rounded-full bg-accent/15 blur-3xl" />
          <div className="relative flex flex-col items-center text-center">
            <Ring value={a.score} size={128} stroke={10} label="résumé health" />
            <p className="mt-3 text-xs uppercase tracking-wider text-muted">Résumé health</p>
            {a.headline && <p className="mt-1 text-sm leading-snug">{a.headline}</p>}
          </div>
          <div className="relative mt-5 space-y-2.5">
            {a.parts.map((p) => (
              <div key={p.key} title={p.note}>
                <div className="mb-1 flex justify-between text-xs">
                  <span>
                    {p.label} <span className="text-muted">· {p.weight}%</span>
                  </span>
                  <span className="truncate pl-2 text-muted">{p.note}</span>
                </div>
                <Bar value={p.value} color={scoreColor(p.value * 100)} />
              </div>
            ))}
          </div>
          <details className="relative mt-4 text-[11px] text-muted">
            <summary className="inline-flex cursor-pointer items-center gap-1 select-none">
              <Info className="h-3 w-3" /> How is this calculated?
            </summary>
            <p className="mt-1 leading-relaxed">
              Structure, Impact and Language are measured from your text (sections, bullets with numbers, strong verbs). Market fit compares your skills with the most
              requested skills across your real hirist matches. Content is an AI review. It measures writing quality and market alignment; it does not predict any ATS
              or recruiter decision.
            </p>
          </details>
        </motion.div>

        <div className="space-y-4">
          {/* Market skills */}
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="rounded-3xl border border-line bg-panel p-5">
            <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted">What your matches ask for · from {Math.min(20, jobs.length)} hirist jobs</p>
            <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
              {a.market.map((m, i) => (
                <div key={m.skill} className="flex items-center gap-2 text-sm">
                  {m.youHave ? <Check className="h-3.5 w-3.5 shrink-0 text-good" /> : <X className="h-3.5 w-3.5 shrink-0 text-bad" />}
                  <span className={`w-36 truncate ${m.youHave ? "" : "text-bad"}`}>{m.skill}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-panel-2">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ background: m.youHave ? "var(--good)" : "var(--bad)" }}
                      initial={{ width: 0 }}
                      animate={{ width: `${(m.jobs / marketMax) * 100}%` }}
                      transition={{ duration: 0.6, delay: i * 0.03 }}
                    />
                  </div>
                  <span className="w-6 text-right text-xs tabular-nums text-muted">{m.jobs}</span>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Sections */}
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="grid gap-3 sm:grid-cols-2">
            {a.measures.sections.map((s) => {
              const r = a.sections.find((x) => x.key === s.key);
              return (
                <div key={s.key} className={`rounded-2xl border p-4 ${s.present ? "border-line bg-panel" : s.core ? "border-bad/40 bg-bad/5" : "border-line/60 bg-panel/50"}`}>
                  <div className="flex items-center gap-2">
                    <FileText className={`h-4 w-4 ${s.present ? "text-accent" : "text-muted"}`} />
                    <span className="text-sm font-medium">{s.label}</span>
                    <span className="ml-auto text-xs tabular-nums" style={{ color: r ? scoreColor(r.score * 10) : undefined }}>
                      {s.present ? (r ? `${r.score}/10` : "✓") : s.core ? "missing" : "optional"}
                    </span>
                  </div>
                  {r ? (
                    <>
                      <p className="mt-2 text-xs text-muted">{r.issue}</p>
                      <p className="mt-1 text-xs text-foreground/90">→ {r.fix}</p>
                    </>
                  ) : (
                    !s.present && s.core && <p className="mt-2 text-xs text-muted">Recruiters look for this. Add a short {s.label.toLowerCase()} section.</p>
                  )}
                </div>
              );
            })}
          </motion.div>
        </div>
      </div>

      {/* Bullet doctor */}
      {a.bulletFixes.length > 0 && (
        <div className="rounded-3xl border border-line bg-panel p-5">
          <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted">Bullet doctor · weakest lines, rewritten</p>
          <div className="space-y-3">
            {a.bulletFixes.map((b, i) => (
              <motion.div key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} className="grid items-center gap-2 md:grid-cols-[1fr_auto_1fr]">
                <p className="rounded-xl bg-panel-2 p-3 text-sm text-foreground/70 line-through decoration-bad/50">{b.before}</p>
                <ArrowRight className="hidden h-4 w-4 text-muted md:block" />
                <div className="rounded-xl border border-good/30 bg-good/5 p-3 text-sm">
                  {b.after}
                  <p className="mt-1 text-[11px] text-good">{b.why}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      )}

      {/* Rewrite */}
      {!rw ? (
        <div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed border-accent/40 bg-accent/5 p-6 text-center">
          <Wand2 className="h-6 w-6 text-accent" />
          <p className="font-medium">Generate an improved résumé</p>
          <p className="max-w-md text-xs text-muted">Keeps every real fact. Where a number is missing it leaves a [placeholder] for you to fill. It never invents one. Then it re-scores the result with the same formula.</p>
          {err && <p className="text-sm text-bad">{err}</p>}
          <button
            onClick={improve}
            disabled={rwBusy}
            className="mt-2 inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent disabled:opacity-60"
          >
            {rwBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {rwBusy ? "Rewriting and re-scoring… (~20 s)" : "Improve my résumé"}
          </button>
        </div>
      ) : (
        <motion.div id="rewrite" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-3xl border border-line bg-panel p-5">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-3">
              <Ring value={a.score} size={56} stroke={6} label="before" />
              <ArrowRight className="h-4 w-4 text-muted" />
              <Ring value={rw.after.score} size={56} stroke={6} label="after" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {rw.after.score >= a.score ? `+${rw.after.score - a.score} points` : `${rw.after.score - a.score} points`}, re-scored with the same formula
              </p>
              {rw.placeholders > 0 && <p className="text-xs text-warn">Fill {rw.placeholders} [placeholders] with your real numbers before sending.</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="flex rounded-xl border border-line p-0.5 text-xs">
                {(["after", "compare"] as const).map((k) => (
                  <button key={k} onClick={() => setView(k)} className={`rounded-lg px-3 py-1.5 ${view === k ? "bg-accent font-semibold text-on-accent" : "text-muted"}`}>
                    {k === "after" ? "Improved" : "Before / after"}
                  </button>
                ))}
              </div>
              <IconBtn onClick={() => navigator.clipboard?.writeText(rw.markdown)} icon={<Copy className="h-3.5 w-3.5" />} label="Copy" />
              <IconBtn onClick={() => download(rw.markdown, `${profile.name.replace(/\s+/g, "_")}_resume.md`)} icon={<Download className="h-3.5 w-3.5" />} label=".md" />
              <IconBtn onClick={() => window.print()} icon={<Printer className="h-3.5 w-3.5" />} label="PDF" />
            </div>
          </div>
          <AnimatePresence mode="wait">
            {view === "after" ? (
              <motion.div key="after" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="resume-md mt-5 rounded-2xl border border-line bg-white p-6 text-[13px] text-neutral-900 shadow-sm md:p-8">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{rw.markdown}</ReactMarkdown>
              </motion.div>
            ) : (
              <motion.div key="cmp" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-5 grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl border border-line p-4">
                  <p className="mb-2 text-[11px] uppercase tracking-wider text-muted">Before · {a.score}</p>
                  <pre className="whitespace-pre-wrap font-sans text-[12px] leading-relaxed text-foreground/75">{text}</pre>
                </div>
                <div className="resume-md rounded-2xl bg-white p-4 text-[12px] text-neutral-900">
                  <p className="mb-2 text-[11px] uppercase tracking-wider text-neutral-500">After · {rw.after.score}</p>
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{rw.markdown}</ReactMarkdown>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          {/* print-only copy */}
          <div id="print-resume" className="resume-md hidden">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{rw.markdown}</ReactMarkdown>
          </div>
        </motion.div>
      )}
    </div>
  );
}

function IconBtn({ onClick, icon, label }: { onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button onClick={onClick} className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-1.5 text-xs hover:border-accent">
      {icon} {label}
    </button>
  );
}

function download(content: string, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/markdown" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
