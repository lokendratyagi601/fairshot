export type Profile = {
  name: string;
  headline: string;
  years: number | null;
  city: string | null;
  preferredCities: string[];
  expectedCtc: number | null; // LPA
  skills: string[]; // normalised to hirist skill names where possible
  remoteOnly?: boolean;
  summary?: string;
};

/** Compact job row as returned by hirist search_jobs. */
export type JobRow = {
  id: number;
  title: string;
  company_id: number;
  company: string;
  min_experience_yrs: number | null;
  max_experience_yrs: number | null;
  min_salary_lpa: number | null;
  max_salary_lpa: number | null;
  work_mode: string;
  status: string;
  posted_on: string;
  applications_count: number;
  cities: string;
  skills: string;
};

export type ScorePart = { key: string; label: string; weight: number; value: number; note: string };

export type MatchedJob = JobRow & {
  fit: number;
  parts: ScorePart[];
  matchedSkills: string[];
  missingSkills: string[];
};

export type Funnel = Record<string, number>;

export type RealityCheck = {
  job: {
    id: number;
    title: string;
    company: string;
    company_id: number;
    functional_area: string | null;
    min_experience_yrs: number | null;
    max_experience_yrs: number | null;
    min_salary_lpa: number | null;
    max_salary_lpa: number | null;
    salary_disclosed: boolean;
    work_mode: string;
    cities: string[];
    skills: { name: string; mustHave: boolean }[];
    posted_at: string;
    applications_count: number;
    description: string;
  };
  you: { score: number; parts: ScorePart[]; matched: string[]; missingMust: string[]; missingNice: string[] };
  pool: {
    size: number; // applicants scored by hirist (max 50)
    total: number; // total applications on the job
    scores: { score: number; status: string | null }[]; // anonymised
    rank: number; // 1 = best
    percentile: number; // share of applicants you beat
    advancedAvgScore: number | null; // avg score of applicants recruiters acted on positively
    advancedSkills: { skill: string; share: number; youHave: boolean }[];
  };
  job_funnel: FunnelStats;
  company_funnel: FunnelStats;
  company: { jobs_posted: number; active_jobs: number; avg_max_lpa: number | null };
  pay: {
    skill: string | null;
    job_max: number | null;
    job_min: number | null;
    market_avg_max: number | null;
    supply_median_expected: number | null;
    supply_p75_expected: number | null;
    candidates_per_active_job: number | null;
    yourExpected: number | null;
  };
  verdict?: Verdict;
  mcpCalls: string[];
};

export type FunnelStats = {
  total: number;
  heardBack: number; // share with any recruiter action
  positive: number; // shortlisted / called / downloaded
  rejected: number;
  silent: number; // still "Applied" = no recruiter action
  raw: Funnel;
};

export type Verdict = {
  call: "Apply now" | "Stretch" | "Skip";
  headline: string;
  why: string[];
  gaps: string[];
  pitch: string;
  ai: boolean;
};
