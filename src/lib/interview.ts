import "server-only";
import { callTool } from "./mcp";
import { llmJson } from "./llm";
import type { Profile } from "./types";

export type InterviewQuestion = {
  id: string;
  kind: "technical" | "project" | "behavioral" | "role";
  question: string;
  focus: string; // what it probes, shown to the user
  rubric: string[]; // key points a strong answer covers (revealed after answering)
};

export type AnswerFeedback = {
  scores: { relevance: number; technical: number; clarity: number; communication: number }; // 0–10, AI-judged
  overall: number; // 0–100
  verdict: string;
  covered: string[];
  missing: string[];
  suggestions: string[];
  strongerAnswer: string;
  measured: { words: number; wpm: number | null; fillers: number; fillerWords: Record<string, number> };
};

export type JobContext = { id?: number; title: string; company?: string; description?: string; skills?: string[] };

type JobDetail = { id: number; title: string; company: string; description: string; skills: string[] };

/** Pulls the real job from hirist so questions are about the actual job, not a generic JD. */
export async function loadJob(jobId: number): Promise<JobContext> {
  const j = await callTool<JobDetail>("get_job", { job_id: jobId });
  return {
    id: j.id,
    title: j.title,
    company: j.company,
    description: (j.description ?? "").slice(0, 3500),
    skills: (j.skills ?? []).map((s) => s.replace(/\s*\(must-have\)\s*$/i, "")),
  };
}

export async function generateQuestions(profile: Profile, resumeText: string, job: JobContext, count: number): Promise<InterviewQuestion[]> {
  const res = await llmJson<{ questions: Omit<InterviewQuestion, "id">[] }>(
    `You are a senior engineering interviewer at an Indian tech company. Write ${count} interview questions for THIS candidate and THIS job.
Mix: at least one deep-dive on a specific project or achievement from the résumé, technical questions on the job's must-have skills
(prefer ones the candidate claims, and include one on a skill they are missing), and one behavioral/role question.
Questions must be specific (name the technology, project or scenario), answerable verbally in 1–2 minutes, one question each (no multi-part lists).
Return {"questions":[{"kind":"technical"|"project"|"behavioral"|"role","question":string,"focus":string (<=8 words),"rubric":string[] (3–5 key points a strong answer covers)}]}`,
    JSON.stringify({
      job,
      candidate: { headline: profile.headline, years: profile.years, skills: profile.skills, summary: profile.summary },
      resume: resumeText.slice(0, 6000),
    }),
    5000,
  );
  return (res.questions ?? []).slice(0, count).map((q, i) => ({ ...q, id: `q${i + 1}`, rubric: (q.rubric ?? []).slice(0, 5) }));
}

const FILLERS = ["um", "uh", "erm", "hmm", "like", "basically", "actually", "you know", "kind of", "sort of", "i mean"];

/** Objective speech metrics computed from the transcript (not AI-judged). */
export function measure(answer: string, durationSec?: number) {
  const lower = ` ${answer.toLowerCase().replace(/[^a-z' ]+/g, " ")} `;
  const words = answer.trim() ? answer.trim().split(/\s+/).length : 0;
  const fillerWords: Record<string, number> = {};
  for (const f of FILLERS) {
    const n = lower.split(` ${f} `).length - 1;
    if (n) fillerWords[f] = n;
  }
  return {
    words,
    wpm: durationSec && durationSec > 5 ? Math.round((words / durationSec) * 60) : null,
    fillers: Object.values(fillerWords).reduce((a, b) => a + b, 0),
    fillerWords,
  };
}

export async function evaluateAnswer(
  q: InterviewQuestion,
  answer: string,
  profile: Profile,
  job: JobContext,
  durationSec?: number,
): Promise<AnswerFeedback> {
  const measured = measure(answer, durationSec);
  const ai = await llmJson<Omit<AnswerFeedback, "measured" | "overall">>(
    `You are a fair, specific interview coach. Evaluate the candidate's spoken answer (it is a speech-to-text transcript, so ignore transcription glitches and punctuation).
Score 0–10 each: relevance (answers what was asked), technical (correctness and depth), clarity (structure: situation → action → result, concrete examples),
communication (concise, confident, appropriate length). Be honest: a vague or very short answer must score low.
Return {"scores":{"relevance":n,"technical":n,"clarity":n,"communication":n},"verdict":string (one sentence),"covered":string[] (rubric points they hit),
"missing":string[] (important points they missed),"suggestions":string[] (2–3 concrete fixes),"strongerAnswer":string (a 90–130 word model answer in first person,
using ONLY the candidate's real background from the profile; do not invent employers or numbers — use placeholders like [X%] where a metric is needed)}`,
    JSON.stringify({ job: { title: job.title, company: job.company, skills: job.skills }, question: q, answer, speechMetrics: measured, candidate: { headline: profile.headline, years: profile.years, skills: profile.skills, summary: profile.summary } }),
    4000,
  );
  const clamp = (n: unknown) => Math.max(0, Math.min(10, Number(n) || 0));
  const scores = {
    relevance: clamp(ai.scores?.relevance),
    technical: clamp(ai.scores?.technical),
    clarity: clamp(ai.scores?.clarity),
    communication: clamp(ai.scores?.communication),
  };
  const overall = Math.round(((scores.relevance * 0.3 + scores.technical * 0.35 + scores.clarity * 0.2 + scores.communication * 0.15) / 10) * 100);
  return {
    scores,
    overall,
    verdict: ai.verdict ?? "",
    covered: ai.covered ?? [],
    missing: ai.missing ?? [],
    suggestions: (ai.suggestions ?? []).slice(0, 3),
    strongerAnswer: ai.strongerAnswer ?? "",
    measured,
  };
}
