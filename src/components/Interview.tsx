"use client";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  Briefcase,
  Check,
  ChevronDown,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { MatchedJob, Profile } from "@/lib/types";
import { Bar, Ring, scoreColor } from "./ui";
import { appendParagraph, LiveWaveform, playTts, useDictation } from "./Voice";

type Q = { id: string; kind: string; question: string; focus: string; rubric: string[] };
type Job = { id?: number; title: string; company?: string; skills?: string[] };
type Feedback = {
  scores: { relevance: number; technical: number; clarity: number; communication: number };
  overall: number;
  verdict: string;
  covered: string[];
  missing: string[];
  suggestions: string[];
  strongerAnswer: string;
  measured: { words: number; wpm: number | null; fillers: number; fillerWords: Record<string, number> };
};
type Turn = { q: Q; answer: string; durationSec?: number; feedback: Feedback };

const DIMS: { key: keyof Feedback["scores"]; label: string }[] = [
  { key: "relevance", label: "Relevance" },
  { key: "technical", label: "Technical depth" },
  { key: "clarity", label: "Clarity & structure" },
  { key: "communication", label: "Communication" },
];
const KIND_STYLE: Record<string, string> = {
  technical: "bg-accent/15 text-accent",
  project: "bg-good/15 text-good",
  behavioral: "bg-warn/15 text-warn",
  role: "bg-foreground/10 text-foreground",
};

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok || data.error) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data as T;
}

export function Interview({
  profile,
  resumeText,
  jobs,
  defaultJobId,
  voice,
}: {
  profile: Profile;
  resumeText: string;
  jobs: MatchedJob[];
  defaultJobId: number | null;
  voice: boolean;
}) {
  const [phase, setPhase] = useState<"setup" | "loading" | "session" | "summary">("setup");
  const [target, setTarget] = useState<string>(defaultJobId ? String(defaultJobId) : jobs[0] ? String(jobs[0].id) : "custom");
  const [role, setRole] = useState(profile.headline);
  const [count, setCount] = useState(4);
  const [speakOn, setSpeakOn] = useState(voice);
  const [job, setJob] = useState<Job | null>(null);
  const [questions, setQuestions] = useState<Q[]>([]);
  const [idx, setIdx] = useState(0);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setError(null);
    setPhase("loading");
    try {
      const r = await post<{ job: Job; questions: Q[] }>("/api/interview/questions", {
        profile,
        resumeText,
        jobId: target !== "custom" ? Number(target) : undefined,
        role: target === "custom" ? role : undefined,
        count,
      });
      setJob(r.job);
      setQuestions(r.questions);
      setIdx(0);
      setTurns([]);
      setPhase("session");
    } catch (e) {
      setError((e as Error).message);
      setPhase("setup");
    }
  }

  if (phase === "setup" || phase === "loading")
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-2xl">
        <div className="relative overflow-hidden rounded-3xl border border-line bg-panel p-6 md:p-8">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent/20 blur-3xl" />
          <div className="mb-6 flex items-center gap-3">
            <InterviewerOrb speaking={phase === "loading"} />
            <div>
              <h2 className="text-xl font-semibold">Mock interview</h2>
              <p className="text-sm text-muted">On the actual job, from your résumé. Voice in, voice out.</p>
            </div>
          </div>

          <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted">Interview for</label>
          <div className="relative">
            <Briefcase className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="w-full appearance-none rounded-xl border border-line bg-panel-2 py-2.5 pl-9 pr-9 text-sm outline-none focus:border-accent"
            >
              {[...jobs.slice(0, 15), ...jobs.slice(15).filter((j) => String(j.id) === target)].map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} · {j.company} · fit {j.fit}
                </option>
              ))}
              <option value="custom">Custom role…</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          </div>
          {target === "custom" && (
            <input
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="e.g. Senior Backend Engineer, payments"
              className="mt-2 w-full rounded-xl border border-line bg-panel-2 px-3 py-2.5 text-sm outline-none focus:border-accent"
            />
          )}
          {target !== "custom" && <p className="mt-1.5 text-xs text-muted">Questions use this real job&apos;s description and must-have skills.</p>}

          <div className="mt-5 flex flex-wrap items-center gap-6">
            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-muted">Questions</p>
              <div className="flex rounded-xl border border-line p-0.5">
                {[3, 4, 5].map((n) => (
                  <button
                    key={n}
                    onClick={() => setCount(n)}
                    className={`rounded-lg px-3.5 py-1.5 text-sm transition ${count === n ? "bg-accent font-semibold text-on-accent" : "text-muted hover:text-foreground"}`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            {voice && (
              <div>
                <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-muted">Interviewer voice</p>
                <button
                  onClick={() => setSpeakOn((v) => !v)}
                  className="inline-flex items-center gap-2 rounded-xl border border-line px-3 py-1.5 text-sm hover:border-accent"
                >
                  {speakOn ? <Volume2 className="h-4 w-4 text-good" /> : <VolumeX className="h-4 w-4 text-muted" />}
                  {speakOn ? "On" : "Off"}
                </button>
              </div>
            )}
          </div>

          {error && <p className="mt-4 rounded-lg border border-bad/40 bg-bad/10 p-2 text-sm text-bad">{error}</p>}
          <button
            onClick={start}
            disabled={phase === "loading"}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-3 text-sm font-semibold text-on-accent transition hover:brightness-110 disabled:opacity-60"
          >
            {phase === "loading" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Reading the job and your résumé…
              </>
            ) : (
              <>
                Start interview <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
          <p className="mt-3 text-center text-[11px] text-muted">
            {voice ? "Questions are spoken by ElevenLabs; your answers are transcribed by ElevenLabs Scribe." : "Type your answers (add an ElevenLabs key for voice)."}
          </p>
        </div>
      </motion.div>
    );

  if (phase === "summary") return <Summary job={job} turns={turns} onRestart={() => setPhase("setup")} />;

  return (
    <Session
      key={questions[idx]?.id}
      job={job}
      q={questions[idx]}
      idx={idx}
      total={questions.length}
      profile={profile}
      voice={voice}
      speakOn={speakOn}
      setSpeakOn={setSpeakOn}
      done={turns.map((t) => t.feedback.overall)}
      onAnswered={(t) => setTurns((ts) => [...ts, t])}
      onNext={() => (idx + 1 < questions.length ? setIdx(idx + 1) : setPhase("summary"))}
      onEnd={() => setPhase(turns.length ? "summary" : "setup")}
    />
  );
}

function InterviewerOrb({ speaking, listening, size = 48 }: { speaking?: boolean; listening?: boolean; size?: number }) {
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} aria-hidden>
      <motion.div
        className="absolute inset-0 rounded-full"
        style={{
          background: listening
            ? "radial-gradient(circle at 30% 30%, #ffb3b3, #f06a6a 60%, #7a1f1f)"
            : "radial-gradient(circle at 30% 30%, #c9d6ff, #7c9cff 55%, #2b3a80)",
          boxShadow: "0 10px 30px -8px rgba(124,156,255,.6), inset -6px -8px 16px rgba(0,0,0,.35)",
        }}
        animate={speaking || listening ? { scale: [1, 1.08, 1] } : { y: [0, -3, 0] }}
        transition={{ duration: speaking || listening ? 0.9 : 3, repeat: Infinity, ease: "easeInOut" }}
      />
      {(speaking || listening) && (
        <motion.div
          className="absolute inset-0 rounded-full border-2"
          style={{ borderColor: listening ? "var(--bad)" : "var(--accent)" }}
          initial={{ scale: 1, opacity: 0.7 }}
          animate={{ scale: 1.6, opacity: 0 }}
          transition={{ duration: 1.4, repeat: Infinity }}
        />
      )}
    </div>
  );
}

function Session({
  job,
  q,
  idx,
  total,
  profile,
  voice,
  speakOn,
  setSpeakOn,
  done,
  onAnswered,
  onNext,
  onEnd,
}: {
  job: Job | null;
  q: Q;
  idx: number;
  total: number;
  profile: Profile;
  voice: boolean;
  speakOn: boolean;
  setSpeakOn: (v: boolean) => void;
  done: number[];
  onAnswered: (t: Turn) => void;
  onNext: () => void;
  onEnd: () => void;
}) {
  const [answer, setAnswer] = useState("");
  const [duration, setDuration] = useState<number | undefined>();
  const [speaking, setSpeaking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fb, setFb] = useState<Feedback | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  // Each recording is appended as its own paragraph. Stopping never submits: the user reviews,
  // edits or records more, then presses "Show my answers".
  const rec = useDictation({
    onFinal: (t, d) => {
      setAnswer((a) => appendParagraph(a, t));
      setDuration((x) => (x ?? 0) + d);
    },
    onError: setErr,
    maxSec: 180,
  });
  const recording = rec.state === "recording";
  const finalizing = rec.state === "finalizing";
  const shown = recording || finalizing ? appendParagraph(answer, rec.live) : answer;
  const words = shown.trim() ? shown.trim().split(/\s+/).length : 0;

  const stopAudio = () => {
    audio.current?.pause();
    setSpeaking(false);
  };
  async function speak(text: string) {
    if (!voice) return;
    stopAudio();
    setSpeaking(true);
    try {
      audio.current = await playTts(text);
      audio.current.onended = () => setSpeaking(false);
    } catch {
      setSpeaking(false);
    }
  }

  useEffect(() => {
    if (speakOn && voice) {
      const t = setTimeout(() => speak(`Question ${idx + 1}. ${q.question}`), 350);
      return () => {
        clearTimeout(t);
        audio.current?.pause();
      };
    }
    return () => audio.current?.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit() {
    if (busy || recording || finalizing) return;
    setErr(null);
    setBusy(true);
    stopAudio();
    try {
      const f = await post<Feedback>("/api/interview/evaluate", { question: q, answer, profile, job, durationSec: duration });
      setFb(f);
      onAnswered({ q, answer, durationSec: duration, feedback: f });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* progress */}
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1.5">
          {Array.from({ length: total }).map((_, i) => (
            <div key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-panel-2">
              <motion.div
                className="h-full rounded-full"
                style={{ background: i < done.length ? scoreColor(done[i]) : "var(--accent)" }}
                initial={{ width: 0 }}
                animate={{ width: i < done.length ? "100%" : i === idx ? "35%" : "0%" }}
                transition={{ duration: 0.5 }}
              />
            </div>
          ))}
        </div>
        <span className="text-xs tabular-nums text-muted">
          {idx + 1} / {total}
        </span>
        {voice && (
          <button
            onClick={() => {
              if (speakOn) stopAudio();
              setSpeakOn(!speakOn);
            }}
            className="rounded-lg border border-line p-1.5 text-muted hover:text-foreground"
            aria-label={speakOn ? "Mute interviewer" : "Unmute interviewer"}
            title={speakOn ? "Mute interviewer" : "Unmute interviewer"}
          >
            {speakOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
        )}
        <button onClick={onEnd} className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs text-muted hover:border-bad hover:text-bad">
          <X className="h-3.5 w-3.5" /> End
        </button>
      </div>

      {/* question */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-3xl border border-line bg-panel p-6"
      >
        <div className="pointer-events-none absolute -left-20 -top-20 h-60 w-60 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative flex gap-4">
          <InterviewerOrb speaking={speaking} listening={recording} size={52} />
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
              <span className={`rounded-full px-2 py-0.5 font-medium capitalize ${KIND_STYLE[q.kind] ?? KIND_STYLE.role}`}>{q.kind}</span>
              <span className="text-muted">{q.focus}</span>
              {job && <span className="ml-auto truncate text-muted">{job.title}{job.company ? ` · ${job.company}` : ""}</span>}
            </div>
            <p className="text-lg font-medium leading-snug md:text-xl">{q.question}</p>
            {voice && (
              <button
                onClick={() => (speaking ? stopAudio() : speak(q.question))}
                className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted hover:text-foreground"
              >
                {speaking ? <Pause className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}
                {speaking ? "Pause" : "Replay question"}
              </button>
            )}
          </div>
        </div>
      </motion.div>

      {/* answer: idle → recording → review (record more / edit) → submit */}
      {!fb && (
        <div className={`rounded-3xl border bg-panel p-5 transition ${recording ? "border-bad/60 ring-2 ring-bad/20" : "border-line"}`}>
          <div className="mb-3 flex min-h-9 flex-wrap items-center gap-3">
            {voice && recording && (
              <>
                <button
                  onClick={rec.stop}
                  className="inline-flex items-center gap-2 rounded-full bg-bad px-4 py-2 text-sm font-semibold text-on-accent"
                  aria-label="Stop recording"
                >
                  <Square className="h-3.5 w-3.5 fill-current" /> Stop recording
                </button>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-bad">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-bad" /> REC {fmtSecs(rec.secs)}
                </span>
                <LiveWaveform levels={rec.levels} />
              </>
            )}
            {voice && finalizing && (
              <span className="inline-flex items-center gap-2 text-sm text-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> Finalising transcript…
              </span>
            )}
            {voice && !recording && !finalizing && (
              <button
                onClick={() => {
                  stopAudio();
                  setErr(null);
                  rec.start();
                }}
                disabled={busy}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${
                  answer.trim() ? "border border-good/60 bg-good/10 text-good hover:bg-good/20" : "bg-good text-on-accent hover:brightness-110"
                }`}
              >
                <Mic className="h-4 w-4" />
                {answer.trim() ? "Record more" : "Start recording"}
              </button>
            )}
            <span className="ml-auto text-xs tabular-nums text-muted">
              {words ? `${words} words` : voice ? "or type below" : "Type your answer"}
            </span>
          </div>
          <textarea
            value={shown}
            onChange={(e) => setAnswer(e.target.value)}
            readOnly={recording || finalizing}
            rows={6}
            placeholder={recording ? "Listening… start speaking" : "Your answer appears here as you speak. Edit it freely before you submit."}
            className={`w-full resize-y rounded-2xl bg-panel-2 p-3 text-sm leading-relaxed outline-none focus:ring-1 focus:ring-accent ${recording ? "cursor-default" : ""}`}
            aria-label="Your answer"
            aria-live={recording ? "polite" : undefined}
          />
          {voice && recording && !rec.liveSupported && (
            <p className="mt-2 text-xs text-muted">Live preview isn&apos;t available in this browser. Your words will appear when you stop.</p>
          )}
          {voice && !recording && !finalizing && answer.trim() && !busy && (
            <p className="mt-2 text-xs text-muted">Review or edit your answer. Record more to add to it, or submit when you&apos;re ready.</p>
          )}
          {err && <p className="mt-2 text-sm text-bad">{err}</p>}
          <div className="mt-3 flex justify-end gap-2">
            <button onClick={onNext} disabled={busy} className="rounded-xl px-3 py-2 text-sm text-muted hover:text-foreground disabled:opacity-40">
              Skip
            </button>
            <button
              onClick={submit}
              disabled={busy || recording || finalizing || answer.trim().split(/\s+/).length < 3}
              title={recording || finalizing ? "Stop recording first" : undefined}
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent disabled:opacity-40"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {busy ? "Analysing your answer…" : "Show my answers"}
            </button>
          </div>
        </div>
      )}

      <AnimatePresence>
        {fb && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
            <FeedbackCard fb={fb} answer={answer} voice={voice} onSpeak={speak} />
            <div className="flex justify-end">
              <button onClick={onNext} className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent">
                {idx + 1 < total ? (
                  <>
                    Next question <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  <>
                    See summary <Trophy className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const fmtSecs = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;

function FeedbackCard({ fb, answer, voice, onSpeak }: { fb: Feedback; answer: string; voice: boolean; onSpeak: (t: string) => void }) {
  const [showModel, setShowModel] = useState(false);
  const m = fb.measured;
  return (
    <div className="rounded-3xl border border-line bg-panel p-5">
      <div className="flex flex-wrap items-center gap-5">
        <Ring value={fb.overall} size={76} stroke={7} label="answer score" />
        <div className="min-w-0 flex-1">
          <p className="text-xs uppercase tracking-wider text-muted">Feedback</p>
          <p className="mt-0.5 text-[15px] font-medium leading-snug">{fb.verdict}</p>
        </div>
      </div>

      <div className="mt-5 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {DIMS.map((d) => (
          <div key={d.key}>
            <div className="mb-1 flex justify-between text-xs">
              <span>{d.label}</span>
              <span className="tabular-nums text-muted">{fb.scores[d.key]}/10</span>
            </div>
            <Bar value={fb.scores[d.key] / 10} color={scoreColor(fb.scores[d.key] * 10)} />
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        <Metric label="Words" value={String(m.words)} />
        {m.wpm != null && <Metric label="Pace" value={`${m.wpm} wpm`} tone={m.wpm < 100 || m.wpm > 175 ? "warn" : "good"} hint="Comfortable interview pace is ~110–160 words per minute" />}
        <Metric
          label="Filler words"
          value={String(m.fillers)}
          tone={m.fillers > 4 ? "warn" : "good"}
          hint={Object.entries(m.fillerWords).map(([k, v]) => `${k} ×${v}`).join(", ") || "none"}
        />
        <span className="self-center text-[11px] text-muted">measured from your transcript · scores above are AI-judged</span>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <List title="You covered" items={fb.covered} icon={<Check className="h-3.5 w-3.5 text-good" />} />
        <List title="You missed" items={fb.missing} icon={<X className="h-3.5 w-3.5 text-bad" />} />
      </div>
      {fb.suggestions.length > 0 && (
        <div className="mt-4 rounded-2xl bg-panel-2 p-4">
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">Do this next time</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {fb.suggestions.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </div>
      )}
      <div className="mt-4">
        <button onClick={() => setShowModel((v) => !v)} className="inline-flex items-center gap-1.5 text-sm text-accent">
          <ChevronDown className={`h-4 w-4 transition ${showModel ? "rotate-180" : ""}`} /> {showModel ? "Hide" : "Show"} a stronger answer
        </button>
        <AnimatePresence>
          {showModel && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl border border-line p-3">
                  <p className="mb-1 text-[11px] uppercase tracking-wider text-muted">Your answer</p>
                  <p className="text-sm leading-relaxed text-foreground/80">{answer}</p>
                </div>
                <div className="rounded-2xl border border-good/40 bg-good/5 p-3">
                  <div className="mb-1 flex items-center justify-between">
                    <p className="text-[11px] uppercase tracking-wider text-good">Stronger version</p>
                    {voice && (
                      <button onClick={() => onSpeak(fb.strongerAnswer)} className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-foreground">
                        <Play className="h-3 w-3" /> Listen
                      </button>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed">{fb.strongerAnswer}</p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Metric({ label, value, tone, hint }: { label: string; value: string; tone?: "good" | "warn"; hint?: string }) {
  return (
    <span title={hint} className={`rounded-full border px-2.5 py-1 ${tone === "warn" ? "border-warn/40 text-warn" : tone === "good" ? "border-good/40 text-good" : "border-line text-foreground/80"}`}>
      <span className="text-muted">{label}</span> <b className="font-semibold">{value}</b>
    </span>
  );
}

function List({ title, items, icon }: { title: string; items: string[]; icon: React.ReactNode }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">{title}</p>
      <ul className="space-y-1.5 text-sm">
        {items.slice(0, 5).map((s, i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-1 shrink-0">{icon}</span>
            <span className="text-foreground/90">{s}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Summary({ job, turns, onRestart }: { job: Job | null; turns: Turn[]; onRestart: () => void }) {
  const avg = (f: (t: Turn) => number) => (turns.length ? turns.reduce((a, t) => a + f(t), 0) / turns.length : 0);
  const overall = Math.round(avg((t) => t.feedback.overall));
  const wpms = turns.map((t) => t.feedback.measured.wpm).filter((x): x is number => x != null);
  const fillers = turns.reduce((a, t) => a + t.feedback.measured.fillers, 0);
  const weakest = [...DIMS].sort((a, b) => avg((t) => t.feedback.scores[a.key]) - avg((t) => t.feedback.scores[b.key]))[0];
  const tips = turns.flatMap((t) => t.feedback.suggestions.slice(0, 1)).slice(0, 4);
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-3xl space-y-4">
      <div className="relative overflow-hidden rounded-3xl border border-line bg-panel p-6">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-good/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-6">
          <Ring value={overall} size={96} stroke={8} label="interview score" />
          <div className="min-w-0 flex-1">
            <p className="text-xs uppercase tracking-wider text-muted">Interview summary</p>
            <h2 className="text-xl font-semibold">{job?.title ?? "Mock interview"}</h2>
            <p className="mt-1 text-sm text-muted">
              {turns.length} answered · weakest area: <b className="text-foreground">{weakest.label}</b>
              {wpms.length > 0 && <> · avg pace {Math.round(wpms.reduce((a, b) => a + b, 0) / wpms.length)} wpm</>} · {fillers} filler words
            </p>
          </div>
          <button onClick={onRestart} className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2 text-sm hover:border-accent">
            <RotateCcw className="h-4 w-4" /> Practice again
          </button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-3xl border border-line bg-panel p-5">
          <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted">By skill</p>
          <div className="space-y-3">
            {DIMS.map((d) => {
              const v = avg((t) => t.feedback.scores[d.key]);
              return (
                <div key={d.key}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span>{d.label}</span>
                    <span className="tabular-nums text-muted">{v.toFixed(1)}/10</span>
                  </div>
                  <Bar value={v / 10} color={scoreColor(v * 10)} h={8} />
                </div>
              );
            })}
          </div>
        </div>
        <div className="rounded-3xl border border-line bg-panel p-5">
          <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted">By question</p>
          <div className="flex h-36 items-end gap-3">
            {turns.map((t, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1" title={t.q.question}>
                <span className="text-xs tabular-nums">{t.feedback.overall}</span>
                <motion.div
                  className="w-full rounded-t-lg"
                  style={{ background: scoreColor(t.feedback.overall) }}
                  initial={{ height: 0 }}
                  animate={{ height: `${Math.max(6, t.feedback.overall)}%` }}
                  transition={{ duration: 0.6, delay: i * 0.08 }}
                />
                <span className="text-[11px] capitalize text-muted">{t.q.kind}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {tips.length > 0 && (
        <div className="rounded-3xl border border-line bg-panel p-5">
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">Your top fixes</p>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm">
            {tips.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </div>
      )}
    </motion.div>
  );
}
