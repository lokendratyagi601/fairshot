import type { FunnelStats, Funnel, JobRow, MatchedJob, Profile, ScorePart } from "./types";

/**
 * Scoring mirrors the hirist MCP's own published formulas (describe_schema → "How the tools work"),
 * so a pasted résumé is scored on exactly the same scale as hirist's real candidates.
 */

const METROS: string[][] = [
  ["bengaluru", "bangalore", "blr"],
  ["delhi", "new delhi", "noida", "gurgaon", "gurugram", "greater noida", "faridabad", "ghaziabad", "ncr"],
  ["mumbai", "navi mumbai", "thane", "bombay"],
  ["hyderabad", "secunderabad", "hyd"],
  ["chennai", "madras"],
  ["pune"],
  ["kolkata", "calcutta"],
  ["kochi", "cochin"],
  ["ahmedabad", "gandhinagar"],
];
const ANYWHERE = ["anywhere in india", "any location", "metros", "remote"];

/** hirist rows can carry nulls (e.g. a job with no cities), so every string helper is null-safe. */
const norm = (s: string | null | undefined) => (s ?? "").toString().toLowerCase().trim();

function cityGroup(city: string): string[] {
  const c = norm(city);
  return METROS.find((g) => g.some((x) => c.includes(x) || x === c)) ?? [c];
}

export function locationFits(jobCities: string | null, workMode: string | null, profile: Profile): boolean {
  const jc = norm(jobCities);
  if (workMode === "Remote" || !jc) return true;
  if (ANYWHERE.some((a) => jc.includes(a))) return true;
  const mine = [profile.city, ...(profile.preferredCities ?? [])].filter((c): c is string => typeof c === "string" && !!c.trim());
  return mine.some((c) => cityGroup(c).some((alias) => jc.includes(alias)));
}

export function splitSkills(s: string | null | undefined): string[] {
  return (s ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

function expFit(years: number | null, min: number | null, max: number | null, nearLow: number, nearHigh: number) {
  if (years == null) return { v: 0.5, note: "experience unknown" };
  const lo = min ?? -Infinity;
  const hi = max ?? Infinity;
  if (years >= lo && years <= hi) return { v: 1, note: `${years} yrs is in the ${min ?? 0}–${max ?? "+"} yr range` };
  if (years >= lo - nearLow && years <= hi + nearHigh)
    return { v: 0.4, note: `${years} yrs is just outside ${min ?? 0}–${max ?? "+"} yrs` };
  return { v: 0, note: `${years} yrs vs ${min ?? 0}–${max ?? "+"} yrs required` };
}

/** Job-seeker-side fit (hirist match_jobs_to_candidate weights: 45/20/15/12/8). */
export function scoreJobForProfile(job: JobRow, profile: Profile): MatchedJob {
  const jobSkills = splitSkills(job.skills);
  const mine = new Set((profile.skills ?? []).map(norm));
  const matched = jobSkills.filter((s) => mine.has(norm(s)));
  const missing = jobSkills.filter((s) => !mine.has(norm(s)));
  const skillV = jobSkills.length ? matched.length / jobSkills.length : 0;
  const exp = expFit(profile.years, job.min_experience_yrs, job.max_experience_yrs, 1, 1);
  const loc = locationFits(job.cities, job.work_mode, profile);
  let salV = 0.5;
  let salNote = "salary not disclosed";
  if (profile.expectedCtc != null && job.max_salary_lpa != null) {
    if (job.max_salary_lpa >= profile.expectedCtc) {
      salV = 1;
      salNote = `pays up to ${job.max_salary_lpa} LPA (you want ${profile.expectedCtc})`;
    } else if (job.max_salary_lpa >= 0.85 * profile.expectedCtc) {
      salV = 0.6;
      salNote = `tops out at ${job.max_salary_lpa} LPA, a bit under your ${profile.expectedCtc}`;
    } else {
      salV = 0.1;
      salNote = `tops out at ${job.max_salary_lpa} LPA, well under your ${profile.expectedCtc}`;
    }
  }
  const parts: ScorePart[] = [
    { key: "skills", label: "Skills", weight: 45, value: skillV, note: `${matched.length}/${jobSkills.length} of the job's skills` },
    { key: "exp", label: "Experience", weight: 20, value: exp.v, note: exp.note },
    { key: "loc", label: "Location", weight: 15, value: loc ? 1 : 0, note: loc ? "location works for you" : `job is in ${job.cities}` },
    { key: "pay", label: "Pay", weight: 12, value: salV, note: salNote },
    // functional-area match needs hirist's internal id; we credit it when the title overlaps the user's headline
    {
      key: "role",
      label: "Role",
      weight: 8,
      value: headlineOverlap(profile.headline, job.title) ? 1 : 0,
      note: headlineOverlap(profile.headline, job.title) ? "same kind of role as yours" : "different role family",
    },
  ];
  return { ...job, fit: total(parts), parts, matchedSkills: matched, missingSkills: missing };
}

/** Recruiter-side score (hirist match_candidates_to_job weights: 35/20/20/13/12) — same scale as real applicants. */
export function scoreProfileForJob(
  profile: Profile,
  job: {
    skills: { name: string; mustHave: boolean }[];
    min_experience_yrs: number | null;
    max_experience_yrs: number | null;
    max_salary_lpa: number | null;
    work_mode: string;
    cities: string[];
  },
) {
  const mine = new Set((profile.skills ?? []).map(norm));
  const matched = job.skills.filter((s) => mine.has(norm(s.name))).map((s) => s.name);
  const must = job.skills.filter((s) => s.mustHave);
  const mustMatched = must.filter((s) => mine.has(norm(s.name)));
  const exp = expFit(profile.years, job.min_experience_yrs, job.max_experience_yrs, 1, 2);
  const loc = job.cities.length === 0 || locationFits(job.cities.join(", "), job.work_mode, profile);
  let salV = 0.5;
  let salNote = "expected CTC unknown";
  if (profile.expectedCtc != null && job.max_salary_lpa != null) {
    if (profile.expectedCtc <= job.max_salary_lpa) {
      salV = 1;
      salNote = "your expected CTC is within budget";
    } else if (profile.expectedCtc <= 1.15 * job.max_salary_lpa) {
      salV = 0.5;
      salNote = "your expected CTC is slightly over budget";
    } else {
      salV = 0;
      salNote = "your expected CTC is over budget";
    }
  }
  const parts: ScorePart[] = [
    { key: "skills", label: "Skills", weight: 35, value: job.skills.length ? matched.length / job.skills.length : 0, note: `${matched.length}/${job.skills.length} job skills` },
    { key: "must", label: "Must-haves", weight: 20, value: must.length ? mustMatched.length / must.length : 1, note: must.length ? `${mustMatched.length}/${must.length} must-haves` : "no must-haves listed" },
    { key: "exp", label: "Experience", weight: 20, value: exp.v, note: exp.note },
    { key: "loc", label: "Location", weight: 13, value: loc ? 1 : 0, note: loc ? "location fits" : "location doesn't fit" },
    { key: "pay", label: "Pay", weight: 12, value: salV, note: salNote },
  ];
  return {
    score: total(parts),
    parts,
    matched,
    missingMust: must.filter((s) => !mine.has(norm(s.name))).map((s) => s.name),
    missingNice: job.skills.filter((s) => !s.mustHave && !mine.has(norm(s.name))).map((s) => s.name),
  };
}

function total(parts: ScorePart[]) {
  return Math.round(parts.reduce((a, p) => a + p.weight * p.value, 0));
}

const STOP = new Set(["senior", "junior", "lead", "engineer", "developer", "sr", "jr", "the", "and", "of", "-", "yrs", "staff", "principal"]);
function headlineOverlap(headline: string, title: string) {
  const words = (s: string) =>
    new Set(
      norm(s)
        .split(/[^a-z0-9+#.]+/)
        .filter((w) => w.length > 1 && !STOP.has(w)),
    );
  const a = words(headline);
  for (const w of words(title)) if (a.has(w)) return true;
  return false;
}

const POSITIVE = ["Shortlisted", "Called", "Downloaded"];
export function funnelStats(raw: Funnel | null | undefined): FunnelStats {
  const f = raw ?? {};
  const total = Object.values(f).reduce((a, b) => a + b, 0);
  const pick = (ks: string[]) => ks.reduce((a, k) => a + (f[k] ?? 0), 0);
  const silent = pick(["Applied"]);
  const share = (n: number) => (total ? n / total : 0);
  return {
    total,
    heardBack: share(total - silent),
    positive: share(pick(POSITIVE)),
    rejected: share(pick(["Rejected"])),
    silent: share(silent),
    raw: f,
  };
}

export const isPositive = (status: string | null) => !!status && POSITIVE.includes(status);
