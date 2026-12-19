"use client";
import { useEffect, useRef, useState } from "react";
import { AgentChat } from "@/components/AgentChat";
import { appendParagraph, MicButton } from "@/components/Voice";
import { Interview } from "@/components/Interview";
import { ResumeLab } from "@/components/ResumeLab";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { motion, MotionConfig } from "motion/react";
import { FileText, IndianRupee, MessageSquareReply, Mic, Target, Users } from "lucide-react";
import { RealityPanel, RealitySkeleton } from "@/components/RealityPanel";
import { Card, Chip, lpa, Ring } from "@/components/ui";
import { SAMPLE_RESUME } from "@/lib/sample";
import type { MatchedJob, Profile, RealityCheck } from "@/lib/types";

type Status = {
  mcp: { ok: boolean; tools?: number; error?: string };
  llm: { configured: boolean; model: string };
  voice?: { configured: boolean };
  dataset?: {
    jobs: number;
    applications: number;
    companies: number;
    candidates: number;
  } | null;
};

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok || data.error)
    throw new Error(data.error ?? `HTTP ${res.status}`);
  return data as T;
}

export default function Home() {
  const [status, setStatus] = useState<Status | null>(null);
  const [text, setText] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [via, setVia] = useState<"ai" | "heuristic" | null>(null);
  const [jobs, setJobs] = useState<MatchedJob[] | null>(null);
  const [searched, setSearched] = useState(0);
  const [strongCount, setStrongCount] = useState(0);
  const [phase, setPhase] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [checks, setChecks] = useState<
    Record<number, RealityCheck | "loading" | { error: string }>
  >({});
  const [newSkill, setNewSkill] = useState("");
  const [previews, setPreviews] = useState<Record<number, RealityCheck>>({});
  const [sortBy, setSortBy] = useState<"fit" | "odds">("fit");
  const [tab, setTabState] = useState<"odds" | "resume" | "interview">("odds");
  const [visited, setVisited] = useState<Record<string, boolean>>({
    odds: true,
  });
  const setTab = (t: "odds" | "resume" | "interview") => {
    setTabState(t);
    setVisited((v) => ({ ...v, [t]: true }));
  };
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  const busy = useRef(false); // guards against double submits (double-click, drop + click)

  async function analyse(file?: File, spoken?: string) {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    setJobs(null);
    setChecks({});
    setSelected(null);
    try {
      let p: { profile: Profile; via: "ai" | "heuristic"; text?: string };
      if (file) {
        setPhase(
          isPdf(file)
            ? `Reading ${file.name}…`
            : `Reading ${file.name} with AI vision (≈15 s)…`,
        );
        const upload = await prepareUpload(file);
        const fd = new FormData();
        fd.append("file", upload, upload.name);
        const res = await fetch("/api/profile", { method: "POST", body: fd });
        const data = await res.json().catch(() => ({
          error:
            res.status === 413
              ? "That file is too large for the server. Try a smaller PDF or a lower-resolution photo."
              : `Upload failed (HTTP ${res.status}). Please try again.`,
        }));
        if (!res.ok || data.error)
          throw new Error(data.error ?? `HTTP ${res.status}`);
        setPhase(`Read ${file.name} ✓ · finding your skills…`);
        p = data;
        if (p.text) setText(p.text); // show what we read, so the user can check / edit it
      } else {
        setPhase(
          "Reading your résumé and mapping skills to hirist's vocabulary…",
        );
        p = await post("/api/profile", { text: spoken ?? text });
      }
      setProfile(p.profile);
      setVia(p.via);
      await rematch(p.profile);
    } catch (e) {
      setError(
        (e as Error).message === "Failed to fetch"
          ? "Couldn't reach the FairShot server. Check your connection and try again."
          : (e as Error).message,
      );
      setPhase(null);
      setProfile(null);
    } finally {
      busy.current = false;
    }
  }

  async function rematch(p: Profile) {
    setError(null);
    setPhase(
      `Searching live hirist jobs for ${p.skills.slice(0, 3).join(", ")}…`,
    );
    try {
      const r = await post<{
        jobs: MatchedJob[];
        searched: number;
        strong: number;
      }>("/api/jobs", { profile: p });
      setJobs(r.jobs);
      setSearched(r.searched);
      setStrongCount(r.strong);
      setChecks({});
      setPreviews({});
      if (r.jobs[0]) openJob(r.jobs[0].id, p);
      prefetch(
        r.jobs.slice(1, 10).map((j) => j.id),
        p,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPhase(null);
    }
  }

  // Odds at a glance: run the data-only Reality Check for the top jobs in the background (no LLM cost).
  async function prefetch(ids: number[], p: Profile) {
    for (let i = 0; i < ids.length; i += 3) {
      await Promise.all(
        ids.slice(i, i + 3).map((id) =>
          post<RealityCheck>("/api/reality", {
            profile: p,
            jobId: id,
            verdict: false,
          })
            .then((r) => setPreviews((m) => ({ ...m, [id]: r })))
            .catch(() => {}),
        ),
      );
    }
  }

  async function openJob(id: number, p = profile) {
    if (!p) return;
    setSelected(id);
    if (window.innerWidth < 1024)
      setTimeout(
        () => panelRef.current?.scrollIntoView({ behavior: "smooth" }),
        50,
      );
    const existing = checks[id];
    if (existing && existing !== "loading" && !("error" in existing)) return;
    setChecks((c) => ({ ...c, [id]: "loading" }));
    try {
      const r = await post<RealityCheck>("/api/reality", {
        profile: p,
        jobId: id,
      });
      setChecks((c) => ({ ...c, [id]: r }));
    } catch (e) {
      setChecks((c) => ({ ...c, [id]: { error: (e as Error).message } }));
    }
  }

  const edit = (patch: Partial<Profile>) =>
    profile && setProfile({ ...profile, ...patch });
  const current = selected != null ? checks[selected] : undefined;

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto w-full max-w-[1600px] px-4 py-5 md:px-6">
        <header className="mb-5 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-accent text-lg font-black text-on-accent">
              F
            </div>
            <div>
              <h1 className="text-lg font-bold leading-none">FairShot</h1>
              <p className="text-xs text-muted">
                Know your odds before you apply
              </p>
            </div>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2 text-xs">
            {/* compact live-integration chips; details on hover */}
            <StatusPill
              ok={status?.mcp.ok}
              label="hirist"
              title={
                status?.mcp.ok
                  ? `hirist MCP connected · ${status.mcp.tools} tools`
                  : status
                    ? "hirist MCP offline"
                    : "connecting…"
              }
            />
            <StatusPill
              ok={status?.llm.configured}
              label="AI"
              title={
                status?.llm.configured
                  ? `Divyam LLM · ${status.llm.model}`
                  : "LLM off: rules mode"
              }
            />
            {status?.voice?.configured && (
              <StatusPill
                ok
                label="Voice"
                title="ElevenLabs text-to-speech + Scribe speech-to-text"
              />
            )}
            {profile && (
              <button
                onClick={() => {
                  setProfile(null);
                  setJobs(null);
                  setSelected(null);
                  setText("");
                  setError(null);
                  setTabState("odds");
                  setVisited({ odds: true });
                }}
                className="rounded-full border border-line bg-panel px-3 py-1.5 transition hover:border-accent"
              >
                New résumé
              </button>
            )}
            <ThemeSwitcher />
          </div>
        </header>

        {!profile || (!jobs && phase) ? (
          <Landing
            text={text}
            setText={setText}
            onGo={() => analyse()}
            onFile={(f) => analyse(f)}
            onSpoken={(t) => setText((prev) => appendParagraph(prev, t))}
            voice={!!status?.voice?.configured}
            dataset={status?.dataset ?? null}
            phase={phase}
            error={error}
          />
        ) : (
          <>
            <nav
              className="mb-4 flex gap-1 rounded-2xl border border-line bg-panel/70 p-1 backdrop-blur sm:w-fit"
              aria-label="Sections"
            >
              {(
                [
                  ["odds", "My odds", Target],
                  ["resume", "Résumé lab", FileText],
                  ["interview", "Mock interview", Mic],
                ] as const
              ).map(([k, label, Icon]) => (
                <button
                  key={k}
                  onClick={() => setTab(k)}
                  aria-current={tab === k ? "page" : undefined}
                  className={`relative inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm transition sm:flex-none ${
                    tab === k
                      ? "bg-accent font-semibold text-on-accent shadow-lg shadow-accent/20"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </nav>
            {/* tabs stay mounted once opened, so an analysis or an interview in progress survives switching */}
            {visited.resume && (
              <div hidden={tab !== "resume"}>
                <ResumeLab
                  profile={profile}
                  text={text}
                  jobs={jobs ?? []}
                  targetTitle={jobs?.find((j) => j.id === selected)?.title}
                />
              </div>
            )}
            {visited.interview && (
              <div hidden={tab !== "interview"}>
                <Interview
                  profile={profile}
                  resumeText={text}
                  jobs={jobs ?? []}
                  defaultJobId={selected}
                  voice={!!status?.voice?.configured}
                />
              </div>
            )}
            {
              <div
                hidden={tab !== "odds"}
                className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)_380px]"
              >
                {/* Left: profile + jobs */}
                <div className="space-y-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto scroll-thin lg:pr-1">
                  <Card
                    title={profile.name}
                    sub={`${profile.headline}${via === "ai" ? " · parsed by AI" : ""}`}
                  >
                    <div className="mb-2 grid grid-cols-3 gap-2 text-xs">
                      <NumField
                        label="Years"
                        value={profile.years}
                        onChange={(v) => edit({ years: v })}
                      />
                      <NumField
                        label="Expect (LPA)"
                        value={profile.expectedCtc}
                        onChange={(v) => edit({ expectedCtc: v })}
                      />
                      <label className="block">
                        <span className="text-muted">City</span>
                        <input
                          value={profile.city ?? ""}
                          onChange={(e) =>
                            edit({ city: e.target.value || null })
                          }
                          className="mt-0.5 w-full rounded-md border border-line bg-panel-2 px-1.5 py-1"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {profile.skills.map((s) => (
                        <Chip
                          key={s}
                          tone="accent"
                          onRemove={() =>
                            edit({
                              skills: profile.skills.filter((x) => x !== s),
                            })
                          }
                        >
                          {s}
                        </Chip>
                      ))}
                    </div>
                    <form
                      className="mt-2 flex gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (
                          newSkill.trim() &&
                          !profile.skills.includes(newSkill.trim())
                        )
                          edit({
                            skills: [...profile.skills, newSkill.trim()],
                          });
                        setNewSkill("");
                      }}
                    >
                      <input
                        value={newSkill}
                        onChange={(e) => setNewSkill(e.target.value)}
                        placeholder="+ add skill"
                        className="flex-1 rounded-md border border-line bg-panel-2 px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => rematch(profile)}
                        disabled={!!phase}
                        className="rounded-md bg-accent px-2 py-1 text-xs font-semibold text-on-accent disabled:opacity-50"
                      >
                        {phase ? "…" : "Re-match"}
                      </button>
                    </form>
                  </Card>

                  {error && (
                    <p className="rounded-lg border border-bad/40 bg-bad/10 p-2 text-sm text-bad">
                      {error}
                    </p>
                  )}
                  <div className="flex items-center gap-2 px-1">
                    <p className="flex-1 text-xs text-muted">
                      {phase ??
                        `Top ${jobs?.length ?? 0} of ${searched} live hirist jobs`}
                    </p>
                    <div
                      className="flex rounded-lg border border-line text-[11px]"
                      role="group"
                      aria-label="Rank jobs by"
                    >
                      {(["fit", "odds"] as const).map((k) => (
                        <button
                          key={k}
                          onClick={() => setSortBy(k)}
                          className={`px-2 py-1 ${sortBy === k ? "rounded-lg bg-accent font-semibold text-on-accent" : "text-muted"}`}
                          title={
                            k === "odds"
                              ? "Fit × how often the company actually replies"
                              : "hirist fit score"
                          }
                        >
                          {k === "fit" ? "Best fit" : "Best odds"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    {sortJobs(jobs ?? [], sortBy, {
                      ...previews,
                      ...doneChecks(checks),
                    }).map((j, i) => (
                      <JobCard
                        key={j.id}
                        j={j}
                        i={i}
                        active={j.id === selected}
                        check={checks[j.id]}
                        preview={(() => {
                          const c = checks[j.id];
                          return c && c !== "loading" && !("error" in c)
                            ? c
                            : previews[j.id];
                        })()}
                        onClick={() => openJob(j.id)}
                      />
                    ))}
                    {jobs && jobs.length === 0 && (
                      <p className="text-sm text-muted">
                        No matching active jobs. Try adding skills or clearing
                        the city.
                      </p>
                    )}
                  </div>
                </div>

                {/* Centre: reality check */}
                <div ref={panelRef} className="min-w-0 space-y-3">
                  {jobs && jobs.length > 0 && (
                    <StandSummary
                      jobs={jobs}
                      searched={searched}
                      strong={strongCount}
                      checks={{ ...previews, ...doneChecks(checks) }}
                      onOpen={(id) => openJob(id)}
                    />
                  )}
                  {current === "loading" ? (
                    <RealitySkeleton />
                  ) : current && "error" in current ? (
                    <Card title="Couldn't run the Reality Check">
                      <p className="text-sm text-bad">{current.error}</p>
                      <button
                        onClick={() => selected && openJob(selected)}
                        className="mt-2 rounded-md border border-line px-3 py-1 text-sm"
                      >
                        Retry
                      </button>
                    </Card>
                  ) : current ? (
                    <RealityPanel
                      r={current}
                      voice={!!status?.voice?.configured}
                    />
                  ) : (
                    <Card>
                      <p className="text-sm text-muted">
                        Pick a job to see your real odds.
                      </p>
                    </Card>
                  )}
                </div>

                {/* Right: agent */}
                <div className="lg:col-span-2 xl:col-span-1 xl:sticky xl:top-4 xl:h-[calc(100vh-2rem)]">
                  <Card
                    title="Ask hirist"
                    sub="AI agent over the live hirist MCP"
                    className="flex h-[560px] flex-col xl:h-full"
                  >
                    <div className="min-h-0 flex-1">
                      <AgentChat
                        profile={profile}
                        enabled={!!status?.llm.configured}
                      />
                    </div>
                  </Card>
                </div>
              </div>
            }
          </>
        )}
      </div>
    </MotionConfig>
  );
}

function doneChecks(
  c: Record<number, RealityCheck | "loading" | { error: string }>,
) {
  const out: Record<number, RealityCheck> = {};
  for (const [k, v] of Object.entries(c))
    if (v !== "loading" && !("error" in v)) out[Number(k)] = v;
  return out;
}

/** "Best odds" = fit discounted by the company's real reply rate (jobs not yet checked keep a neutral 25%). */
function oddsScore(j: MatchedJob, r?: RealityCheck) {
  const reply =
    r && r.company_funnel.total >= 10 ? r.company_funnel.heardBack : 0.25;
  const standing = r && r.pool.size ? 0.7 + 0.3 * r.pool.percentile : 0.85;
  return j.fit * standing * (0.2 + reply);
}
function sortJobs(
  jobs: MatchedJob[],
  by: "fit" | "odds",
  checks: Record<number, RealityCheck>,
) {
  if (by === "fit") return jobs;
  return [...jobs].sort(
    (a, b) => oddsScore(b, checks[b.id]) - oddsScore(a, checks[a.id]),
  );
}

function Stat({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] uppercase tracking-wider text-muted">{k}</p>
      <p className="truncate text-lg font-semibold leading-tight">{v}</p>
      {sub && <p className="truncate text-[11px] text-muted">{sub}</p>}
    </div>
  );
}

function StandSummary({
  jobs,
  searched,
  strong,
  checks,
  onOpen,
}: {
  jobs: MatchedJob[];
  searched: number;
  strong: number;
  checks: Record<number, RealityCheck>;
  onOpen: (id: number) => void;
}) {
  const checked = jobs.filter((j) => checks[j.id]);
  const withPool = checked.filter((j) => checks[j.id].pool.size > 0);
  const avgBeat = withPool.length
    ? withPool.reduce((a, j) => a + checks[j.id].pool.percentile, 0) /
      withPool.length
    : null;
  const withReply = checked.filter(
    (j) => checks[j.id].company_funnel.total >= 10,
  );
  const avgReply = withReply.length
    ? withReply.reduce((a, j) => a + checks[j.id].company_funnel.heardBack, 0) /
      withReply.length
    : null;
  const best = [...checked].sort(
    (a, b) => oddsScore(b, checks[b.id]) - oddsScore(a, checks[a.id]),
  )[0];
  const gapCount = new Map<string, number>();
  for (const j of checked)
    for (const g of checks[j.id].you.missingMust)
      gapCount.set(g, (gapCount.get(g) ?? 0) + 1);
  const topGap = [...gapCount.entries()].sort((a, b) => b[1] - a[1])[0];
  return (
    <section
      className="rise rounded-2xl border border-accent/30 bg-gradient-to-r from-accent/10 to-transparent p-4"
      aria-label="Where you stand"
    >
      <p className="mb-3 text-sm font-semibold">
        Where you stand · across your top {checked.length || jobs.length} jobs
      </p>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat
          k="Strong fits"
          v={`${strong} jobs`}
          sub={`fit ≥ 75, of ${searched} searched`}
        />
        <Stat
          k="Vs. real applicants"
          v={
            avgBeat != null
              ? `Top ${Math.max(1, Math.round((1 - avgBeat) * 100))}%`
              : "…"
          }
          sub="average across checked jobs"
        />
        <Stat
          k="Companies reply"
          v={avgReply != null ? `${Math.round(avgReply * 100)}%` : "…"}
          sub="avg share of applicants heard back"
        />
        <Stat
          k="Most-missed must-have"
          v={topGap ? topGap[0] : checked.length ? "None 🎉" : "…"}
          sub={
            topGap
              ? `missing in ${topGap[1]} of ${checked.length} jobs`
              : undefined
          }
        />
      </div>
      {best && (
        <button
          onClick={() => onOpen(best.id)}
          className="mt-3 w-full truncate rounded-lg border border-good/40 bg-good/10 px-3 py-1.5 text-left text-sm text-good hover:bg-good/20"
        >
          ★ Best bet: <b>{best.title}</b> at {best.company}: fit {best.fit}
          {checks[best.id].company_funnel.total >= 10 &&
            `, company replies to ${Math.round(checks[best.id].company_funnel.heardBack * 100)}%`}{" "}
          →
        </button>
      )}
    </section>
  );
}

function StatusPill({
  ok,
  label,
  title,
}: {
  ok?: boolean;
  label: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-2.5 py-1.5"
    >
      <i
        className={`inline-block h-1.5 w-1.5 rounded-full ${ok ? "bg-good" : ok === false ? "bg-warn" : "animate-pulse bg-muted"}`}
      />
      {label}
    </span>
  );
}

function NumField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  return (
    <label className="block">
      <span className="text-muted">{label}</span>
      <input
        type="number"
        step="0.5"
        min={0}
        value={value ?? ""}
        onChange={(e) =>
          onChange(e.target.value === "" ? null : Number(e.target.value))
        }
        className="mt-0.5 w-full rounded-md border border-line bg-panel-2 px-1.5 py-1"
      />
    </label>
  );
}

function JobCard({
  j,
  i,
  active,
  check,
  preview,
  onClick,
}: {
  j: MatchedJob;
  i: number;
  active: boolean;
  check?: RealityCheck | "loading" | { error: string };
  preview?: RealityCheck;
  onClick: () => void;
}) {
  const v =
    check && check !== "loading" && !("error" in check)
      ? check.verdict?.call
      : null;
  return (
    <button
      onClick={onClick}
      style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}
      className={`rise flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${
        active
          ? "border-accent bg-accent/10"
          : "border-line bg-panel hover:border-accent/50"
      }`}
    >
      <Ring value={j.fit} size={44} stroke={5} label="fit" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{j.title}</p>
        <p className="truncate text-xs text-muted">
          {j.company} · {j.cities.split(",")[0]} ·{" "}
          {j.max_salary_lpa
            ? `up to ${lpa(j.max_salary_lpa)}`
            : "salary hidden"}
        </p>
        <p className="mt-0.5 text-[11px] text-muted">
          {j.matchedSkills.length}/
          {j.matchedSkills.length + j.missingSkills.length} skills ·{" "}
          {j.applications_count} applicants · {j.posted_on}
        </p>
        {preview && (
          <p className="mt-1 flex flex-wrap gap-x-2 text-[11px]">
            {preview.pool.size > 0 && (
              <span
                className={
                  preview.pool.rank <= 3 ? "text-good" : "text-foreground/80"
                }
              >
                rank #{preview.pool.rank}/{preview.pool.size}
              </span>
            )}
            {preview.company_funnel.total > 0 && (
              <span
                className={
                  preview.company_funnel.heardBack >= 0.3
                    ? "text-good"
                    : preview.company_funnel.heardBack >= 0.1
                      ? "text-warn"
                      : "text-bad"
                }
              >
                replies {Math.round(preview.company_funnel.heardBack * 100)}%
              </span>
            )}
            {preview.you.missingMust.length > 0 && (
              <span className="text-muted">
                −{preview.you.missingMust.length} must-have
              </span>
            )}
          </p>
        )}
      </div>
      {v && (
        <span
          className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold text-on-accent"
          style={{
            background:
              v === "Apply now"
                ? "var(--good)"
                : v === "Stretch"
                  ? "var(--warn)"
                  : "var(--bad)",
          }}
        >
          {v}
        </span>
      )}
    </button>
  );
}

/** Phone photos are often 4–12 MB; shrink images to ≤2000px JPEG before upload (keeps text legible, stays under body limits). */
async function prepareUpload(file: File): Promise<File> {
  if (!isImage(file) || file.size < 1.5 * 1024 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file; // the server still validates and reports a clear error
  }
}

const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
const isImage = (f: File) => /^image\/(jpe?g|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);

const ACCEPT =
  ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";
const MAX_MB = 8;

function Landing({
  text,
  setText,
  onGo,
  onFile,
  onSpoken,
  voice,
  dataset,
  phase,
  error,
}: {
  dataset: Status["dataset"];
  text: string;
  setText: (s: string) => void;
  onGo: () => void;
  onFile: (f: File) => void;
  onSpoken: (t: string) => void;
  voice: boolean;
  phase: string | null;
  error: string | null;
}) {
  const [drag, setDrag] = useState(false);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [live, setLive] = useState<string | null>(null); // words being spoken right now
  const shown = live != null ? appendParagraph(text, live) : text;
  const inputRef = useRef<HTMLInputElement>(null);
  const pick = (f?: File | null) => {
    setFileErr(null);
    if (!f) return;
    if (!isPdf(f) && !isImage(f))
      return setFileErr(
        /\.docx?$/i.test(f.name)
          ? "Word files aren't supported yet. Save it as PDF and upload that."
          : "Upload a PDF, JPG, PNG or WebP file.",
      );
    if (f.size === 0) return setFileErr("That file is empty.");
    if (isPdf(f) && f.size > 4 * 1024 * 1024)
      return setFileErr("PDF is larger than 4 MB. Export a smaller copy (text-only PDFs are usually < 500 KB).");
    if (f.size > MAX_MB * 1024 * 1024)
      return setFileErr(`File is larger than ${MAX_MB} MB.`);
    onFile(f);
  };
  return (
    <div className="mx-auto max-w-3xl py-6 rise">
      <h2 className="text-center text-3xl font-bold leading-tight md:text-5xl">
        Stop applying blind.
        <br />
        <span className="text-accent">See your real odds.</span>
      </h2>
      <p className="mx-auto mt-4 max-w-md text-center text-muted">
        Your fit, rank, reply odds and fair pay on every job, from real hirist data.
      </p>
      <div
        className={`mt-8 rounded-2xl border bg-panel p-3 transition ${drag ? "border-accent ring-2 ring-accent/40" : "border-line"}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (!phase) setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (!phase) pick(e.dataTransfer.files?.[0]);
        }}
      >
        <textarea
          value={shown}
          readOnly={live != null}
          onChange={(e) => setText(e.target.value)}
          rows={10}
          placeholder="Paste your résumé, upload a PDF / JPG, or just describe yourself: experience, stack, city, expected CTC…"
          className="w-full resize-y rounded-xl bg-panel-2 p-3 text-sm outline-none focus:ring-1 focus:ring-accent"
          aria-label="Your résumé"
          disabled={!!phase}
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={() => inputRef.current?.click()}
            disabled={!!phase}
            className="rounded-lg border border-accent/60 bg-accent/10 px-3 py-2 text-sm text-accent hover:bg-accent/20 disabled:opacity-50"
          >
            ⬆ Upload PDF / JPG
          </button>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            aria-label="Upload résumé file"
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <MicButton
            enabled={voice}
            disabled={!!phase}
            onTranscript={onSpoken}
            onLive={setLive}
            onError={setFileErr}
          />
          <button
            onClick={() => setText(SAMPLE_RESUME)}
            disabled={!!phase}
            className="rounded-lg border border-line px-3 py-2 text-sm hover:border-accent"
          >
            Use a sample persona
          </button>
          <span className="text-xs text-muted">
            or drop a file here · not stored
          </span>
          <button
            onClick={onGo}
            disabled={!!phase || live != null || text.trim().length < 30}
            className="ml-auto rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-on-accent disabled:opacity-40"
          >
            {phase ? "Working…" : "Show my odds →"}
          </button>
        </div>
        {phase && (
          <p className="mt-3 flex items-center gap-2 text-sm text-muted">
            <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-accent border-t-transparent" />
            {phase}
          </p>
        )}
        {(fileErr || error) && (
          <p className="mt-3 rounded-lg border border-bad/40 bg-bad/10 p-2 text-sm text-bad">
            {fileErr || error}
          </p>
        )}
      </div>
      {dataset && (
        <p className="mt-5 text-center text-xs text-muted">
          Live on the hirist MCP:{" "}
          <b className="text-foreground">
            {dataset.jobs.toLocaleString("en-IN")}
          </b>{" "}
          jobs ·{" "}
          <b className="text-foreground">
            {dataset.applications.toLocaleString("en-IN")}
          </b>{" "}
          real applications with recruiter outcomes ·{" "}
          <b className="text-foreground">
            {dataset.companies.toLocaleString("en-IN")}
          </b>{" "}
          hiring companies
        </p>
      )}
      <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        {(
          [
            [Target, "Real fit", "hirist's own formula"],
            [Users, "Your rank", "vs. actual applicants"],
            [MessageSquareReply, "Reply odds", "does anyone answer?"],
            [IndianRupee, "Fair pay", "band vs. market"],
          ] as const
        ).map(([Icon, t, d], i) => (
          <motion.div
            key={t}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 + i * 0.06 }}
            whileHover={{ y: -3 }}
            className="rounded-2xl border border-line bg-panel/70 p-4"
          >
            <span className="mb-2 grid h-8 w-8 place-items-center rounded-lg bg-accent/15 text-accent">
              <Icon className="h-4 w-4" />
            </span>
            <p className="text-sm font-semibold">{t}</p>
            <p className="text-xs text-muted">{d}</p>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
