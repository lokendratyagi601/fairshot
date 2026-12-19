"use client";
import { memo, useState } from "react";
import { CheckCircle2, Send, UserPlus } from "lucide-react";
import type { FunnelStats, RealityCheck } from "@/lib/types";
import { Bar, Card, Chip, lpa, pct, Ring, scoreColor } from "./ui";
import { ListenButton } from "./Voice";

const STATUS_COLOR: Record<string, string> = {
  Shortlisted: "var(--good)",
  Called: "var(--good)",
  Downloaded: "color-mix(in srgb, var(--good) 65%, var(--panel))",
  Viewed: "var(--accent)",
  Saved: "var(--accent)",
  Rejected: "var(--bad)",
  Applied: "var(--silent)",
  Other: "var(--silent)",
};

export function RealitySkeleton() {
  return (
    <div className="space-y-3">
      <div className="skeleton h-24" />
      <div className="grid gap-3 md:grid-cols-2">
        <div className="skeleton h-40" />
        <div className="skeleton h-40" />
      </div>
      <div className="skeleton h-32" />
      <p className="text-center text-xs text-muted">Pulling the job, its real applicant pool, the company&apos;s reply history and market pay…</p>
    </div>
  );
}

export const RealityPanel = memo(function RealityPanel({
  r,
  voice = false,
  applied,
  onApply,
  onReferral,
}: {
  r: RealityCheck;
  voice?: boolean;
  applied?: { appliedAt: string };
  onApply?: () => void;
  onReferral?: () => void;
}) {
  const v = r.verdict;
  const callTone = v?.call === "Apply now" ? "var(--good)" : v?.call === "Stretch" ? "var(--warn)" : "var(--bad)";
  const beyond = Math.max(0, r.pool.total - r.pool.size);
  return (
    <div className="space-y-3">
      {/* Header + verdict */}
      <Card>
        <div className="flex flex-wrap items-start gap-4">
          <Ring value={r.you.score} size={72} stroke={7} label="recruiter score" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold leading-tight">{r.job.title}</h2>
              {v && !applied && (
                <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-on-accent" style={{ background: callTone }}>
                  {v.call}
                </span>
              )}
              {v && (
                <ListenButton
                  enabled={voice}
                  text={`${v.call}. ${v.headline}. ${v.why.join(" ")} Here's a note you could send: ${v.pitch}`.replace(/₹/g, "rupees ").replace(/\bLPA\b/g, "lakh per annum")}
                />
              )}
            </div>
            <p className="mt-0.5 text-sm text-muted">
              {r.job.company} · {r.job.cities.join(", ") || "—"} · {r.job.work_mode} · {r.job.min_experience_yrs ?? 0}–{r.job.max_experience_yrs ?? "+"} yrs ·{" "}
              {r.job.salary_disclosed ? `${lpa(r.job.min_salary_lpa)}–${lpa(r.job.max_salary_lpa)}` : "salary hidden"} · {r.job.applications_count} applicants
            </p>
            {v && <p className="mt-2 text-[15px] font-medium">{v.headline}</p>}
          </div>
          {(onApply || onReferral) && (
            <div className="flex w-full shrink-0 gap-2 sm:w-auto sm:flex-col">
              {onApply &&
                (applied ? (
                  <span
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-good/15 px-4 py-2 text-sm font-semibold text-good"
                    title={`Applied on ${new Date(applied.appliedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · see My applications`}
                  >
                    <CheckCircle2 className="h-4 w-4" /> Applied ✓
                  </span>
                ) : (
                  <button
                    onClick={onApply}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition hover:brightness-110"
                    title="Apply and track this job"
                  >
                    <Send className="h-4 w-4" /> Apply
                  </button>
                ))}
              {onReferral && (
                <button
                  onClick={onReferral}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-accent/60 bg-accent/10 px-4 py-2 text-sm font-semibold text-accent transition hover:bg-accent/20"
                  title="Find people at this company and draft a referral request"
                >
                  <UserPlus className="h-4 w-4" /> Get referral
                </button>
              )}
            </div>
          )}
        </div>
        {v && v.why.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer select-none text-xs text-muted hover:text-foreground">Why? ▾</summary>
            <ul className="mt-2 space-y-1 text-sm text-foreground/90">
              {v.why.map((w, i) => (
                <li key={i} className="flex gap-2">
                  <span style={{ color: callTone }}>▸</span>
                  {w}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        {/* Recruiter score breakdown */}
        <Card title="Recruiter score" sub="The ranking formula recruiters see">
          <div className="space-y-2.5">
            {r.you.parts.map((p) => (
              <div key={p.key}>
                <div className="mb-1 flex justify-between text-xs">
                  <span>
                    {p.label} <span className="text-muted">· {p.weight}%</span>
                  </span>
                  <span className="text-muted">{p.note}</span>
                </div>
                <Bar value={p.value} color={scoreColor(p.value * 100)} />
              </div>
            ))}
          </div>
          {(r.you.missingMust.length > 0 || r.you.missingNice.length > 0) && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {r.you.missingMust.map((s) => (
                <Chip key={s} tone="bad">
                  missing must-have: {s}
                </Chip>
              ))}
              {r.you.missingNice.slice(0, 5).map((s) => (
                <Chip key={s}>nice-to-have: {s}</Chip>
              ))}
            </div>
          )}
        </Card>

        {/* Applicant pool */}
        <Card
          title="You vs. real applicants"
          sub={
            r.pool.size
              ? `${r.pool.size} of ${r.pool.total} applicants · anonymised`
              : "No scored applicants yet"
          }
        >
          {r.pool.size > 0 ? (
            <>
              <PoolStrip r={r} />
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <MiniStat v={`#${r.pool.rank}`} k={`of ${r.pool.size}`} tone="good" />
                <MiniStat v={pct(r.pool.percentile)} k="you beat" />
                <MiniStat v={r.pool.advancedAvgScore != null ? String(r.pool.advancedAvgScore) : "—"} k="shortlisted avg" />
              </div>
              {beyond > 0 && <p className="mt-2 text-[11px] text-muted">+{beyond} more applicants match fewer must-haves</p>}
            </>
          ) : (
            <p className="text-sm text-muted">Be early: nobody with matching skills has applied yet.</p>
          )}
        </Card>

        {/* Reply odds */}
        <Card title="Will anyone reply?" sub="Real recruiter actions">
          <FunnelRow label="This job" f={r.job_funnel} />
          <div className="h-3" />
          <FunnelRow label={`${r.job.company} (all jobs)`} f={r.company_funnel} />
          <Legend />
        </Card>

        {/* Pay honesty */}
        <Card title="Fair pay?" sub={r.pay.skill ? `vs. ${r.pay.skill} market` : undefined}>
          <PayScale r={r} />
        </Card>
      </div>

      {r.pool.advancedSkills.length > 0 && (
        <Card title="What got people shortlisted" sub="✓ you have it · ✗ gap">
          <div className="flex flex-wrap gap-1.5">
            {r.pool.advancedSkills.map((s) => (
              <Chip key={s.skill} tone={s.youHave ? "good" : "bad"}>
                {s.youHave ? "✓" : "✗"} {s.skill} · {pct(s.share)}
              </Chip>
            ))}
          </div>
        </Card>
      )}

      {v && (
        <Card title="Next move" sub={v.ai ? "AI, grounded in the data above" : undefined}>
          {v.gaps.length > 0 && (
            <div className="mb-3">
              <p className="mb-1 text-xs uppercase tracking-wider text-muted">Close these gaps</p>
              <ol className="list-decimal space-y-0.5 pl-5 text-sm">
                {v.gaps.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ol>
            </div>
          )}
          <Pitch text={v.pitch} />
        </Card>
      )}

      {r.job.description && (
        <details className="rounded-xl border border-line bg-panel/60 px-4 py-2 text-sm">
          <summary className="cursor-pointer select-none text-xs text-muted">Read the job description · {r.job.functional_area ?? "role"} · posted {r.job.posted_at.slice(0, 10)}</summary>
          <div className="mt-2 flex flex-wrap gap-1">
            {r.job.skills.map((k) => (
              <Chip key={k.name} tone={r.you.matched.includes(k.name) ? "good" : k.mustHave ? "bad" : "neutral"}>
                {k.name}
                {k.mustHave ? " *" : ""}
              </Chip>
            ))}
          </div>
          <p className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-foreground/85">{r.job.description}</p>
          <p className="mt-1 text-[11px] text-muted">* must-have · green = you have it</p>
        </details>
      )}

      <details className="rounded-xl border border-line bg-panel/60 px-4 py-2 text-xs text-muted">
        <summary className="cursor-pointer select-none">Under the hood: {r.mcpCalls.length} live data calls for this check</summary>
        <ul className="mt-2 space-y-1 font-mono">
          {r.mcpCalls.map((c, i) => (
            <li key={i} className="break-all">
              → {c}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
});

function MiniStat({ v, k, tone }: { v: string; k: string; tone?: "good" }) {
  return (
    <div className="rounded-xl bg-panel-2 px-2 py-2">
      <p className={`text-lg font-semibold tabular-nums leading-none ${tone === "good" ? "text-good" : ""}`}>{v}</p>
      <p className="mt-1 text-[10px] uppercase tracking-wider text-muted">{k}</p>
    </div>
  );
}

function Pitch({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <p className="text-xs uppercase tracking-wider text-muted">Application note</p>
        <button
          className="rounded-md border border-line px-2 py-0.5 text-xs hover:border-accent"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
            } catch {
              return; // nothing copied: don't claim it was
            }
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="rounded-lg border border-line bg-panel-2 p-3 text-sm leading-relaxed">{text}</p>
    </div>
  );
}

function PoolStrip({ r }: { r: RealityCheck }) {
  const min = Math.min(r.you.score, ...r.pool.scores.map((s) => s.score)) - 5;
  const max = Math.max(r.you.score, ...r.pool.scores.map((s) => s.score)) + 5;
  const x = (s: number) => ((s - min) / (max - min)) * 100;
  // stack dots with same score
  const stacks = new Map<number, number>();
  return (
    <div className="relative h-24 rounded-lg bg-panel-2 px-2">
      <div className="absolute inset-x-2 bottom-5 h-px bg-line" />
      {r.pool.scores.map((s, i) => {
        const n = stacks.get(s.score) ?? 0;
        stacks.set(s.score, n + 1);
        return (
          <span
            key={i}
            title={`score ${s.score} · ${s.status ?? "—"}`}
            className="absolute h-2.5 w-2.5 rounded-full"
            style={{ left: `calc(${x(s.score)}% - 5px)`, bottom: 22 + (n % 6) * 10, background: STATUS_COLOR[s.status ?? "Other"] ?? "var(--silent)" }}
          />
        );
      })}
      <div className="absolute top-1 bottom-4 w-0.5 bg-foreground" style={{ left: `${x(r.you.score)}%` }}>
        <span className="absolute -top-0.5 left-1.5 whitespace-nowrap rounded bg-foreground px-1 text-[10px] font-bold text-background">YOU {r.you.score}</span>
      </div>
      <span className="absolute bottom-0.5 left-2 text-[10px] text-muted">{Math.round(min)}</span>
      <span className="absolute right-2 bottom-0.5 text-[10px] text-muted">{Math.round(max)}</span>
    </div>
  );
}

function FunnelRow({ label, f }: { label: string; f: FunnelStats }) {
  if (!f.total)
    return (
      <div className="text-sm">
        <span className="text-muted">{label}:</span> no applications yet
      </div>
    );
  const other = Math.max(0, f.heardBack - f.positive - f.rejected);
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span>{label}</span>
        <span className="text-muted">
          {f.total} applications · <b className="text-foreground">{pct(f.heardBack)}</b> heard back
        </span>
      </div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-panel-2">
        <div style={{ width: pct(f.positive), background: "var(--good)" }} title={`moved forward ${pct(f.positive)}`} />
        <div style={{ width: pct(other), background: "var(--accent)" }} title={`viewed/saved ${pct(other)}`} />
        <div style={{ width: pct(f.rejected), background: "var(--bad)" }} title={`rejected ${pct(f.rejected)}`} />
        <div style={{ width: pct(f.silent), background: "var(--silent)" }} title={`no response ${pct(f.silent)}`} />
      </div>
      <div className="mt-1 flex gap-3 text-[11px] text-muted">
        <span>moved forward {pct(f.positive)}</span>
        <span>rejected {pct(f.rejected)}</span>
        <span>silence {pct(f.silent)}</span>
      </div>
    </div>
  );
}

function Legend() {
  return (
    <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-muted">
      {[
        ["moved forward", "var(--good)"],
        ["viewed/saved", "var(--accent)"],
        ["rejected", "var(--bad)"],
        ["no response", "var(--silent)"],
      ].map(([l, c]) => (
        <span key={l} className="inline-flex items-center gap-1">
          <i className="inline-block h-2 w-2 rounded-full" style={{ background: c }} />
          {l}
        </span>
      ))}
    </div>
  );
}

function PayScale({ r }: { r: RealityCheck }) {
  const p = r.pay;
  const marks: { v: number; label: string; color: string }[] = [];
  if (p.supply_median_expected != null) marks.push({ v: p.supply_median_expected, label: "median ask", color: "var(--muted)" });
  if (p.supply_p75_expected != null) marks.push({ v: p.supply_p75_expected, label: "p75 ask", color: "var(--muted)" });
  if (p.market_avg_max != null) marks.push({ v: p.market_avg_max, label: "avg job max", color: "var(--accent)" });
  if (p.yourExpected != null) marks.push({ v: p.yourExpected, label: "you want", color: "var(--foreground)" });
  marks.sort((a, b) => a.v - b.v);
  const hi = Math.max(p.job_max ?? 0, ...marks.map((m) => m.v)) * 1.15 || 1;
  const x = (v: number) => `${(v / hi) * 100}%`;
  const verdict =
    p.job_max == null
      ? "Salary isn't disclosed — ask for the band before round one."
      : p.yourExpected != null && p.job_max < p.yourExpected
        ? `Tops out at ${lpa(p.job_max)}, below your ${lpa(p.yourExpected)}. Negotiate up front or skip.`
        : p.market_avg_max != null && p.job_max >= p.market_avg_max
          ? `Pays at or above the market for ${p.skill} (${lpa(p.job_max)} vs avg max ${lpa(p.market_avg_max)}).`
          : `Below the market average max for ${p.skill} (${lpa(p.job_max)} vs ${lpa(p.market_avg_max)}).`;
  return (
    <div>
      <div className="relative mx-6 mt-7 mb-9 h-3 rounded-full bg-panel-2">
        {p.job_min != null && p.job_max != null && (
          <div className="absolute h-3 rounded-full bg-good/60" style={{ left: x(p.job_min), width: `calc(${x(p.job_max)} - ${x(p.job_min)})` }} title="this job's band" />
        )}
        {marks.map((m, i) => (
          <div key={m.label} className="absolute -top-1 h-5 w-0.5" style={{ left: x(m.v), background: m.color }}>
            <span
              className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px]"
              style={{ color: m.color, top: i % 2 ? 22 : -16 }}
            >
              {m.label} {lpa(m.v)}
            </span>
          </div>
        ))}
      </div>
      <p className="text-sm">{verdict}</p>
      {p.candidates_per_active_job != null && (
        <p className="mt-1 text-xs text-muted">
          {p.candidates_per_active_job < 1
            ? `${p.skill} is in short supply: ${p.candidates_per_active_job} candidates per active job — you have leverage.`
            : `${p.candidates_per_active_job} candidates per active ${p.skill} job — competition is real.`}
        </p>
      )}
    </div>
  );
}
