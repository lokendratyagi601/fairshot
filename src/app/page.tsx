"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { appendParagraph, MicButton } from "@/components/Voice";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { Assistant } from "@/components/Assistant";
import { RankToggle } from "@/components/RankToggle";
import { AuthScreen, Logo } from "@/components/Auth";
import {
  AccountDialogs,
  AccountMenu,
  type AccountView,
  Modal,
} from "@/components/Account";
import { MotionConfig } from "motion/react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  History,
  Home as HomeIcon,
  Loader2,
  Mic,
  Target,
  Upload,
  X,
} from "lucide-react";
import {
  api,
  type Application,
  fmtDate,
  type SavedResumeMeta,
  UNAUTHORIZED_EVENT,
  type User,
} from "@/lib/client";
import { RealityPanel, RealitySkeleton } from "@/components/RealityPanel";
import { Card, Chip, lpa, Ring } from "@/components/ui";
import { SAMPLE_RESUME } from "@/lib/sample";
import type { MatchedJob, Profile, RealityCheck } from "@/lib/types";

// Heavy, secondary screens load on first use so the first paint and tab switches stay light.
const Loading = () => <div className="skeleton h-64" />;
const ResumeLab = dynamic(
  () => import("@/components/ResumeLab").then((m) => m.ResumeLab),
  { loading: Loading },
);
const Interview = dynamic(
  () => import("@/components/Interview").then((m) => m.Interview),
  { loading: Loading },
);
const ReferralDialog = dynamic(() =>
  import("@/components/Referral").then((m) => m.ReferralDialog),
);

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

const post = <T,>(url: string, body: unknown) => api<T>(url, { body });

/** Auth gate: the whole app sits behind sign-in. Sessions live in an httpOnly cookie, so a refresh keeps you signed in. */
export default function Page() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d) => alive && setUser(d.user ?? null))
      .catch(() => alive && setUser(null));
    const expired = () => {
      setUser((u) => {
        if (u) setNotice("Your session ended. Please sign in again.");
        return null;
      });
    };
    window.addEventListener(UNAUTHORIZED_EVENT, expired);
    return () => {
      alive = false;
      window.removeEventListener(UNAUTHORIZED_EVENT, expired);
    };
  }, []);
  if (user === undefined)
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2
          className="h-6 w-6 animate-spin text-accent"
          aria-label="Loading"
        />
      </div>
    );
  return (
    <MotionConfig reducedMotion="user">
      {user ? (
        // keyed by user: switching accounts starts from a clean slate (no data leaks between users)
        <Workspace
          key={user.id}
          user={user}
          setUser={setUser}
          onSignedOut={() => setUser(null)}
        />
      ) : (
        <AuthScreen
          notice={notice}
          onAuthed={(u) => {
            setNotice(null);
            setUser(u);
          }}
        />
      )}
    </MotionConfig>
  );
}

function Workspace({
  user,
  setUser,
  onSignedOut,
}: {
  user: User;
  setUser: (u: User) => void;
  onSignedOut: () => void;
}) {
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
  const [meta, setMeta] = useState<ResumeMeta | null>(null);
  const [saved, setSaved] = useState<SavedResumeMeta[] | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [accountView, setAccountView] = useState<AccountView>(null);
  const [applyFor, setApplyFor] = useState<RealityCheck | null>(null);
  const [referralFor, setReferralFor] = useState<number | null>(null);

  const refreshSaved = useCallback(() => {
    api<{ resumes: SavedResumeMeta[] }>("/api/resumes")
      .then((r) => setSaved(r.resumes))
      .catch(() => setSaved([]));
  }, []);
  useEffect(() => {
    refreshSaved();
    api<{ applications: Application[] }>("/api/applications")
      .then((r) => setApplications(r.applications))
      .catch(() => {});
  }, [refreshSaved]);
  const appliedByJob = new Map(applications.map((a) => [a.jobId, a]));

  function goHome() {
    setProfile(null);
    setJobs(null);
    setSelected(null);
    setChecks({});
    setPreviews({});
    setText("");
    setMeta(null);
    setError(null);
    setPhase(null);
    setTabState("odds");
    setVisited({ odds: true });
    refreshSaved();
    window.scrollTo({ top: 0 });
  }

  async function useSaved(id: string) {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    setPhase("Loading your saved résumé…");
    try {
      const { resume } = await api<{
        resume: {
          text: string;
          profile: Profile;
          filename: string;
          source: ResumeMeta["source"];
        };
      }>(`/api/resumes/${id}`);
      setText(resume.text);
      setMeta({ filename: resume.filename, source: resume.source });
      setProfile(resume.profile);
      setVia("ai");
      await rematch(resume.profile);
    } catch (e) {
      setError((e as Error).message);
      setPhase(null);
      setProfile(null);
    } finally {
      busy.current = false;
    }
  }

  /** Removes one saved résumé: the list updates at once, and is restored if the server refuses. */
  async function deleteSaved(id: string) {
    const before = saved;
    setError(null);
    setSaved((list) => list?.filter((r) => r.id !== id) ?? list);
    try {
      await api(`/api/resumes/${id}`, { method: "DELETE" });
    } catch (e) {
      setSaved(before);
      setError(`Couldn't remove that résumé: ${(e as Error).message}`);
    }
  }

  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  const busy = useRef(false); // guards against double submits (double-click, drop + click)

  /** Runs only when the user presses "Check my odds" (or picks a saved résumé). */
  async function analyse() {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    setJobs(null);
    setChecks({});
    setSelected(null);
    try {
      setPhase("Reading your résumé and mapping your skills…");
      const p = await post<{ profile: Profile; via: "ai" | "heuristic" }>(
        "/api/profile",
        { text },
      );
      setProfile(p.profile);
      setVia(p.via);
      // save for next time (same text → same entry, just refreshed)
      api("/api/resumes", {
        body: {
          filename: meta?.filename ?? "Pasted résumé",
          source: meta?.source ?? "paste",
          text,
          profile: p.profile,
        },
      })
        .then(refreshSaved)
        .catch(() => {});
      await rematch(p.profile);
    } catch (e) {
      setError((e as Error).message);
      setPhase(null);
      setProfile(null);
    } finally {
      busy.current = false;
    }
  }

  async function rematch(p: Profile) {
    setError(null);
    setPhase(`Searching live jobs for ${p.skills.slice(0, 3).join(", ")}…`);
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
    <>
      <div className="mx-auto w-full max-w-[1600px] px-4 py-5 md:px-6">
        <header className="mb-5 flex flex-wrap items-center gap-3">
          <button
            onClick={goHome}
            className="rounded-xl"
            title="FairShot home"
            aria-label="FairShot home"
          >
            <Logo />
          </button>
          <div className="ml-auto flex items-center gap-2 text-sm">
            {profile && (
              <button
                onClick={goHome}
                title="Back to your résumés"
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-3 py-1.5 transition hover:border-accent"
              >
                <HomeIcon className="h-4 w-4" /> Home
              </button>
            )}
            <ThemeSwitcher />
          </div>
        </header>

        {!profile || (!jobs && phase) ? (
          <Landing
            user={user}
            text={text}
            setText={setText}
            meta={meta}
            setMeta={setMeta}
            saved={saved}
            onGo={() => analyse()}
            onUseSaved={useSaved}
            onRemoveSaved={deleteSaved}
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
                  className={`relative inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-2 text-xs transition sm:flex-none sm:gap-2 sm:px-4 sm:text-sm ${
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
                className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]"
              >
                {/* Left: profile + jobs */}
                <div className="min-w-0 space-y-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto scroll-thin lg:pr-1">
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
                  <p className="px-1 text-xs text-muted">
                    {phase ??
                      `Top ${jobs?.length ?? 0} of ${searched} live jobs`}
                  </p>
                  <RankToggle value={sortBy} onChange={setSortBy} />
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
                        applied={appliedByJob.has(j.id)}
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
                      applied={appliedByJob.get(current.job.id)}
                      onApply={() => setApplyFor(current)}
                      onReferral={() => setReferralFor(current.job.id)}
                    />
                  ) : (
                    <Card>
                      <p className="text-sm text-muted">
                        Pick a job to see your real odds.
                      </p>
                    </Card>
                  )}
                </div>
              </div>
            }
          </>
        )}
      </div>
      <div className="h-16" aria-hidden />
      <AccountMenu user={user} onOpen={setAccountView} />
      {/* one assistant per signed-in user: survives tab switches and Home; resets on account switch */}
      <Assistant profile={profile} enabled={!!status?.llm.configured} />
      <AccountDialogs
        view={accountView}
        setView={setAccountView}
        user={user}
        onUser={setUser}
        onSignedOut={onSignedOut}
        applications={applications}
        saved={saved ?? []}
        onDeleteSaved={deleteSaved}
      />
      {referralFor != null && profile && (
        <ReferralDialog
          jobId={referralFor}
          profile={profile}
          resumeText={text}
          onClose={() => setReferralFor(null)}
        />
      )}
      {applyFor && (
        <ApplyDialog
          r={applyFor}
          fit={jobs?.find((j) => j.id === applyFor.job.id)?.fit ?? null}
          onClose={() => setApplyFor(null)}
          onApplied={(a) => {
            setApplications((list) =>
              list.some((x) => x.jobId === a.jobId) ? list : [a, ...list],
            );
            setApplyFor(null);
          }}
        />
      )}
    </>
  );
}

/** Honest application flow: the job data has no employer endpoint, so FairShot records it in your tracker. */
function ApplyDialog({
  r,
  fit,
  onClose,
  onApplied,
}: {
  r: RealityCheck;
  fit: number | null;
  onClose: () => void;
  onApplied: (a: Application) => void;
}) {
  const [note, setNote] = useState(r.verdict?.pitch ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Modal title="Apply to this job" onClose={onClose}>
      <p className="font-semibold">{r.job.title}</p>
      <p className="text-sm text-muted">{r.job.company}</p>
      <label className="mt-4 block">
        <span className="mb-1 block text-xs font-medium text-muted">
          Your application note
        </span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={5}
          className="w-full rounded-xl border border-line bg-panel-2 p-3 text-sm outline-none focus:border-accent"
          placeholder="A short note to the recruiter"
        />
      </label>
      <p className="mt-3 rounded-xl bg-panel-2 p-3 text-xs text-muted">
        This job listing has no online apply link, so nothing is sent to the
        employer. FairShot saves the application and your note to{" "}
        <b className="text-foreground">My applications</b>.
      </p>
      {err && <p className="mt-2 text-sm text-bad">{err}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button
          onClick={onClose}
          className="rounded-xl px-4 py-2 text-sm text-muted hover:text-foreground"
        >
          Cancel
        </button>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              const { application } = await api<{ application: Application }>(
                "/api/applications",
                {
                  body: {
                    jobId: r.job.id,
                    title: r.job.title,
                    company: r.job.company,
                    fit,
                    note,
                  },
                },
              );
              onApplied(application);
            } catch (e) {
              setErr((e as Error).message);
              setBusy(false);
            }
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent disabled:opacity-60"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Apply &amp;
          track
        </button>
      </div>
    </Modal>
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

/**
 * "Shortlist potential" (an estimate, not a probability): fit × where you'd rank among the job's real
 * applicants × how often the company moves applicants forward. Jobs not yet checked use neutral values.
 */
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
              : checked.length
                ? "—"
                : "…"
          }
          sub="average across checked jobs"
        />
        <Stat
          k="Companies reply"
          v={avgReply != null ? `${Math.round(avgReply * 100)}%` : checked.length ? "—" : "…"}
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
  applied,
  onClick,
}: {
  j: MatchedJob;
  i: number;
  active: boolean;
  applied?: boolean;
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
      {applied && (
        <span
          className="shrink-0 rounded-full bg-good/15 px-2 py-0.5 text-[10px] font-semibold text-good"
          title="You applied to this job"
        >
          Applied ✓
        </span>
      )}
      {v && !applied && (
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
    const blob = await new Promise<Blob | null>((r) =>
      canvas.toBlob(r, "image/jpeg", 0.88),
    );
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", {
      type: "image/jpeg",
    });
  } catch {
    return file; // the server still validates and reports a clear error
  }
}

const isPdf = (f: File) =>
  f.type === "application/pdf" || /\.pdf$/i.test(f.name);
const isImage = (f: File) =>
  /^image\/(jpe?g|png|webp)$/.test(f.type) ||
  /\.(jpe?g|png|webp)$/i.test(f.name);

const ACCEPT =
  ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";
const MAX_MB = 8;

export type ResumeMeta = {
  filename: string;
  source: "pdf" | "image" | "text" | "paste" | "voice";
};

function Landing({
  user,
  text,
  setText,
  meta,
  setMeta,
  saved,
  onGo,
  onUseSaved,
  onRemoveSaved,
  onSpoken,
  voice,
  dataset,
  phase,
  error,
}: {
  user: User;
  dataset: Status["dataset"];
  text: string;
  setText: (s: string) => void;
  meta: ResumeMeta | null;
  setMeta: (m: ResumeMeta | null) => void;
  saved: SavedResumeMeta[] | null;
  onGo: () => void;
  onUseSaved: (id: string) => void;
  onRemoveSaved: (id: string) => void;
  onSpoken: (t: string) => void;
  voice: boolean;
  phase: string | null;
  error: string | null;
}) {
  const [drag, setDrag] = useState(false);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [reading, setReading] = useState<string | null>(null); // filename being read
  const [live, setLive] = useState<string | null>(null); // words being spoken right now
  const [pick, setPick] = useState<string | null>(null); // chosen saved résumé
  const shown = live != null ? appendParagraph(text, live) : text;
  const inputRef = useRef<HTMLInputElement>(null);
  const locked = !!phase || !!reading;
  // the chosen résumé must still exist (it may have just been removed); otherwise use the newest
  const chosen = (pick && saved?.some((r) => r.id === pick) ? pick : saved?.[0]?.id) ?? null;

  /** Step 1: validate + read the file. Nothing is analysed until the user presses Check my odds. */
  async function upload(f?: File | null) {
    setFileErr(null);
    if (!f || locked) return;
    if (!isPdf(f) && !isImage(f))
      return setFileErr(
        /\.docx?$/i.test(f.name)
          ? "Word files aren't supported yet. Save it as PDF and upload that."
          : "Upload a PDF, JPG, PNG or WebP file.",
      );
    if (f.size === 0) return setFileErr("That file is empty.");
    if (isPdf(f) && f.size > 4 * 1024 * 1024)
      return setFileErr(
        "PDF is larger than 4 MB. Export a smaller copy (text PDFs are usually < 500 KB).",
      );
    if (f.size > MAX_MB * 1024 * 1024)
      return setFileErr(`File is larger than ${MAX_MB} MB.`);
    setReading(f.name);
    try {
      const up = await prepareUpload(f);
      const form = new FormData();
      form.append("file", up, up.name);
      const r = await api<{ text: string; source: "pdf" | "image" | "text" }>(
        "/api/resume/extract",
        { form },
      );
      setText(r.text);
      setMeta({ filename: f.name, source: r.source });
    } catch (e) {
      setFileErr((e as Error).message);
    } finally {
      setReading(null);
    }
  }

  return (
    <div className="mx-auto max-w-3xl py-4 rise">
      <h2 className="text-center text-3xl font-bold leading-tight md:text-4xl">
        Hi {user.firstName},{" "}
        <span className="text-accent">let&apos;s see your real odds.</span>
      </h2>
      <p className="mx-auto mt-3 max-w-md text-center text-sm text-muted">
        Fit, rank, reply odds and fair pay on every matching job.
      </p>

      {saved && saved.length > 0 && (
        <section
          className="mt-8 rounded-3xl border border-line bg-panel p-4"
          aria-label="Saved résumés"
        >
          <div className="mb-3 flex items-center gap-2">
            <History className="h-4 w-4 text-muted" />
            <p className="text-sm font-semibold">Your saved résumés</p>
          </div>
          <div
            className="grid gap-2 sm:grid-cols-2"
            role="radiogroup"
            aria-label="Choose a saved résumé"
          >
            {saved.slice(0, 4).map((r) => (
              <div key={r.id} className="group relative">
                <button
                  role="radio"
                  aria-checked={chosen === r.id}
                  onClick={() => setPick(r.id)}
                  disabled={locked}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-3 pr-9 text-left transition ${chosen === r.id ? "border-accent bg-accent/10" : "border-line bg-panel-2 hover:border-accent/50"}`}
                >
                  <span
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${chosen === r.id ? "bg-accent text-on-accent" : "bg-panel text-muted"}`}
                  >
                    {chosen === r.id ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <FileText className="h-4 w-4" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {r.filename}
                    </span>
                    <span className="block truncate text-[11px] text-muted">
                      {fmtDate(r.savedAt)} · {r.profile.skills.length} skills
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation(); // never selects the card underneath
                    if (pick === r.id) setPick(null); // removed the selected one: fall back to the newest remaining
                    onRemoveSaved(r.id);
                  }}
                  disabled={locked}
                  aria-label={`Remove saved résumé ${r.filename}`}
                  title="Remove saved resume"
                  className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full text-muted transition hover:bg-bad/10 hover:text-bad focus-visible:opacity-100 disabled:opacity-0 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="mt-3 flex justify-end">
            <button
              onClick={() => chosen && onUseSaved(chosen)}
              disabled={!chosen || locked}
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition hover:brightness-110 disabled:opacity-50"
            >
              Move with this résumé <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      <div
        className={`mt-6 rounded-3xl border bg-panel p-3 transition ${drag ? "border-accent ring-2 ring-accent/40" : "border-line"}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (!locked) setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          upload(e.dataTransfer.files?.[0]);
        }}
      >
        {saved && saved.length > 0 && (
          <p className="px-1 pb-2 text-xs font-medium uppercase tracking-wider text-muted">
            Or use a new résumé
          </p>
        )}
        {(meta || reading) && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border border-line bg-panel-2 px-3 py-2 text-sm">
            {reading ? (
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-good" />
            )}
            <span className="min-w-0 flex-1 truncate">
              <b className="font-medium">{reading ?? meta?.filename}</b>
              <span className="text-muted">
                {reading
                  ? isPdf({ name: reading, type: "" } as File)
                    ? " · reading PDF…"
                    : " · reading image with AI (≈15 s)…"
                  : ` · ${meta?.source === "pdf" || meta?.source === "image" ? "uploaded and read" : "ready"} ✓ · ${text.trim().split(/\s+/).filter(Boolean).length} words`}
              </span>
            </span>
            {!reading && (
              <button
                onClick={() => {
                  setMeta(null);
                  setText("");
                }}
                disabled={locked}
                className="rounded-md p-1 text-muted hover:text-bad"
                aria-label="Remove this file"
                title="Remove this file"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
        <textarea
          value={shown}
          readOnly={live != null || !!reading}
          onChange={(e) => {
            setText(e.target.value);
            if (!meta) setMeta({ filename: "Pasted résumé", source: "paste" });
          }}
          rows={meta ? 8 : 6}
          placeholder="Paste your résumé, upload a PDF / JPG, or describe yourself: experience, stack, city, expected CTC…"
          className="w-full resize-y rounded-2xl bg-panel-2 p-3 text-sm outline-none focus:ring-1 focus:ring-accent"
          aria-label="Your résumé"
          disabled={!!phase}
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={() => inputRef.current?.click()}
            disabled={locked}
            title="PDF, JPG, PNG or WebP · up to 8 MB"
            className="inline-flex items-center gap-1.5 rounded-xl border border-accent/60 bg-accent/10 px-3 py-2 text-sm text-accent hover:bg-accent/20 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" /> Upload PDF / JPG
          </button>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            aria-label="Upload résumé file"
            onChange={(e) => {
              upload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <MicButton
            enabled={voice}
            disabled={locked}
            onTranscript={(t) => {
              onSpoken(t);
              if (!meta)
                setMeta({ filename: "Spoken introduction", source: "voice" });
            }}
            onLive={setLive}
            onError={setFileErr}
          />
          <button
            onClick={() => {
              setText(SAMPLE_RESUME);
              setMeta({
                filename: "Sample persona (Aarav Menon)",
                source: "paste",
              });
            }}
            disabled={locked}
            title="Fill in a fictional sample résumé to try FairShot"
            className="rounded-xl border border-line px-3 py-2 text-sm hover:border-accent disabled:opacity-50"
          >
            Try a sample
          </button>
          <button
            onClick={onGo}
            disabled={locked || live != null || text.trim().length < 30}
            title={
              text.trim().length < 30
                ? "Add your résumé first"
                : "Match you against live jobs"
            }
            className="ml-auto inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2 text-sm font-semibold text-on-accent transition hover:brightness-110 disabled:opacity-40"
          >
            {phase ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {phase ? "Working…" : "Check my odds"}{" "}
            {!phase && <ArrowRight className="h-4 w-4" />}
          </button>
        </div>
        {phase && (
          <p
            className="mt-3 flex items-center gap-2 text-sm text-muted"
            aria-live="polite"
          >
            <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
            {phase}
          </p>
        )}
        {(fileErr || error) && (
          <p
            className="mt-3 rounded-xl border border-bad/40 bg-bad/10 p-2 text-sm text-bad"
            role="alert"
          >
            {fileErr || error}
          </p>
        )}
      </div>
      {dataset && (
        <p className="mt-5 text-center text-xs text-muted">
          <b className="text-foreground">
            {dataset.jobs.toLocaleString("en-IN")}
          </b>{" "}
          live jobs ·{" "}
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
    </div>
  );
}
