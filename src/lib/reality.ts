import "server-only";
import { callTool } from "./mcp";
import { hasLlm, llmJson } from "./llm";
import { funnelStats, isPositive, scoreProfileForJob } from "./score";
import type { Funnel, Profile, RealityCheck, Verdict } from "./types";

type JobDetail = {
  id: number;
  company_id: number;
  title: string;
  company: string;
  functional_area: string | null;
  description: string;
  min_experience_yrs: number | null;
  max_experience_yrs: number | null;
  min_salary_lpa: number | null;
  max_salary_lpa: number | null;
  salary_disclosed: number;
  work_mode: string;
  posted_at: string;
  applications_count: number;
  skills: string[];
  cities: string[];
  application_funnel: Funnel;
};
type Applicant = { score: number; application_status: string | null; matched_skills: string[] };
type ApplicantsRes = { results: Applicant[]; job_skills: string[] };
type Company = {
  jobs_posted: number;
  jobs_by_status: Record<string, number>;
  salary_bands: { avg_max_lpa: number | null } | null;
  application_funnel: Funnel;
};
type Market = {
  demand: { avg_max_salary_lpa: number | null };
  supply: { expected_ctc_lpa: { median: number | null; p75: number | null }; candidates_per_active_job: number | null };
};

export async function realityCheck(profile: Profile, jobId: number, withVerdict = true): Promise<RealityCheck> {
  const calls: string[] = [];
  const t = <T,>(name: string, args: Record<string, unknown>) => {
    calls.push(`${name} ${JSON.stringify(args)}`);
    return callTool<T>(name, args);
  };

  const job = await t<JobDetail>("get_job", { job_id: jobId });
  const skills = (job.skills ?? []).map((s) => ({
    name: s.replace(/\s*\(must-have\)\s*$/i, ""),
    mustHave: /\(must-have\)/i.test(s),
  }));
  const marketSkill =
    skills.find((s) => s.mustHave && profile.skills.some((p) => p.toLowerCase() === (s.name ?? "").toLowerCase()))?.name ??
    skills.find((s) => s.mustHave)?.name ??
    skills[0]?.name ??
    null;

  const [applicants, company, market] = await Promise.all([
    t<ApplicantsRes>("match_candidates_to_job", { job_id: jobId, only_applicants: true, limit: 50 }).catch(() => null),
    t<Company>("get_company", { company_id: job.company_id }).catch(() => null),
    marketSkill ? t<Market>("skill_market_insights", { skill: marketSkill }).catch(() => null) : Promise.resolve(null),
  ]);

  const you = scoreProfileForJob(profile, {
    skills,
    min_experience_yrs: job.min_experience_yrs,
    max_experience_yrs: job.max_experience_yrs,
    max_salary_lpa: job.max_salary_lpa,
    work_mode: job.work_mode,
    cities: job.cities ?? [],
  });

  // Applicant pool — anonymised: only scores, statuses and matched skills leave this function.
  const pool = (applicants?.results ?? []).map((a) => ({ score: a.score, status: a.application_status, skills: a.matched_skills ?? [] }));
  const beaten = pool.filter((a) => a.score < you.score).length;
  const ties = pool.filter((a) => a.score === you.score).length;
  const advanced = pool.filter((a) => isPositive(a.status));
  const skillCount = new Map<string, number>();
  for (const a of advanced) for (const s of a.skills ?? []) if (s) skillCount.set(s, (skillCount.get(s) ?? 0) + 1);
  const mine = new Set(profile.skills.map((s) => s.toLowerCase()));
  const advancedSkills = [...skillCount.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([skill, n]) => ({ skill, share: n / advanced.length, youHave: mine.has(skill.toLowerCase()) }));

  const result: RealityCheck = {
    job: {
      id: job.id,
      title: job.title,
      company: job.company,
      company_id: job.company_id,
      functional_area: job.functional_area,
      min_experience_yrs: job.min_experience_yrs,
      max_experience_yrs: job.max_experience_yrs,
      min_salary_lpa: job.min_salary_lpa,
      max_salary_lpa: job.max_salary_lpa,
      salary_disclosed: !!job.salary_disclosed,
      work_mode: job.work_mode,
      cities: job.cities ?? [],
      skills,
      posted_at: job.posted_at,
      applications_count: job.applications_count,
      description: (job.description ?? "").slice(0, 2500),
    },
    you,
    pool: {
      size: pool.length,
      total: job.applications_count,
      scores: pool.map((a) => ({ score: a.score, status: a.status })),
      rank: pool.length - beaten - ties + 1,
      percentile: pool.length ? (beaten + ties / 2) / pool.length : 1,
      advancedAvgScore: advanced.length ? Math.round(advanced.reduce((s, a) => s + a.score, 0) / advanced.length) : null,
      advancedSkills,
    },
    job_funnel: funnelStats(job.application_funnel),
    company_funnel: funnelStats(company?.application_funnel),
    company: {
      jobs_posted: company?.jobs_posted ?? 0,
      active_jobs: company?.jobs_by_status?.active ?? 0,
      avg_max_lpa: company?.salary_bands?.avg_max_lpa ?? null,
    },
    pay: {
      skill: marketSkill,
      job_max: job.max_salary_lpa,
      job_min: job.min_salary_lpa,
      market_avg_max: market?.demand?.avg_max_salary_lpa ?? null,
      supply_median_expected: market?.supply?.expected_ctc_lpa?.median ?? null,
      supply_p75_expected: market?.supply?.expected_ctc_lpa?.p75 ?? null,
      candidates_per_active_job: market?.supply?.candidates_per_active_job ?? null,
      yourExpected: profile.expectedCtc,
    },
    mcpCalls: calls,
  };
  if (withVerdict) result.verdict = await verdict(profile, result);
  return result;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

function ruleVerdict(r: RealityCheck): Verdict {
  const s = r.you.score;
  const call: Verdict["call"] = s >= 70 && r.you.missingMust.length <= 1 ? "Apply now" : s >= 50 ? "Stretch" : "Skip";
  const why = [
    `You score ${s}/100 on the recruiter ranking formula${r.pool.size ? `, ahead of ${pct(r.pool.percentile)} of ${r.pool.size} real applicants` : ""}.`,
    r.company_funnel.total
      ? `${r.job.company} has acted on ${pct(r.company_funnel.heardBack)} of ${r.company_funnel.total} applications; ${pct(r.company_funnel.silent)} never heard back.`
      : `No application history for ${r.job.company} yet.`,
  ];
  return {
    call,
    headline: call === "Apply now" ? "Strong match — worth applying today." : call === "Stretch" ? "Possible, but close the gaps first." : "Low odds — spend your energy elsewhere.",
    why,
    gaps: [...r.you.missingMust, ...r.you.missingNice].slice(0, 4),
    pitch: `I bring ${r.you.matched.slice(0, 4).join(", ")} to the ${r.job.title.replace(/\s*\(.*\)$/, "")} role.`,
    ai: false,
  };
}

async function verdict(profile: Profile, r: RealityCheck): Promise<Verdict> {
  if (!hasLlm()) return ruleVerdict(r);
  try {
    const facts = {
      candidate: { headline: profile.headline, years: profile.years, city: profile.city, expectedCtc: profile.expectedCtc, skills: profile.skills, summary: profile.summary },
      job: { ...r.job, description: r.job.description.slice(0, 1800) },
      yourRecruiterScore: r.you.score,
      scoreBreakdown: r.you.parts.map((p) => `${p.label} ${Math.round(p.value * 100)}% (weight ${p.weight}): ${p.note}`),
      missingMustHaves: r.you.missingMust,
      missingNiceToHaves: r.you.missingNice,
      applicantPool: { scored: r.pool.size, totalApplications: r.pool.total, youBeatShare: r.pool.percentile, rank: r.pool.rank, avgScoreOfShortlisted: r.pool.advancedAvgScore, skillsOfShortlisted: r.pool.advancedSkills },
      thisJobFunnel: { ...r.job_funnel, note: "shares of this job's applications by recruiter action; silent = no action yet" },
      companyFunnel: { ...r.company_funnel, note: "same, across all of this company's jobs" },
      marketForSkill: {
        note: "hirist-wide market data for the job's key skill — NOT this job's funnel",
        skill: r.pay.skill,
        avgMaxSalaryOfJobsLpa: r.pay.market_avg_max,
        candidatesMedianExpectedLpa: r.pay.supply_median_expected,
        candidatesP75ExpectedLpa: r.pay.supply_p75_expected,
        candidatesPerActiveJob: r.pay.candidates_per_active_job,
      },
      thisJobPayBandLpa: [r.pay.job_min, r.pay.job_max],
    };
    const v = await llmJson<Omit<Verdict, "ai">>(
      `You are FairShot, a blunt, kind career analyst for Indian techies. Using ONLY the facts given (real job-market data), decide whether this person should apply. Never name the data platform; say "market data" instead.
Attribute every number to the right source (this job, this company, or the market for the skill). Never invent skills or experience the candidate didn't list.
Return {"call": "Apply now"|"Stretch"|"Skip", "headline": string (<=12 words), "why": string[] (3 bullets, each cites a specific number from the facts),
"gaps": string[] (max 4 concrete things to fix or learn, most important first), "pitch": string (a 2-3 sentence application note in first person that leads with
the candidate's most distinctive, job-relevant strength — no clichés like "passionate", no invented facts)}.`,
      JSON.stringify(facts),
      4000,
    );
    if (!["Apply now", "Stretch", "Skip"].includes(v.call)) v.call = ruleVerdict(r).call;
    return { ...v, why: (v.why ?? []).slice(0, 4), gaps: (v.gaps ?? []).slice(0, 4), ai: true };
  } catch (e) {
    console.error("[reality] verdict LLM failed:", (e as Error).message);
    return ruleVerdict(r);
  }
}
