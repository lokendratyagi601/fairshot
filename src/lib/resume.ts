import "server-only";
import { hasLlm, llm, llmJson, MODEL } from "./llm";
import type { Profile } from "./types";

/**
 * Résumé health = transparent, mostly measured formula:
 *   Structure 20 · Impact 25 · Language 15 · Market fit 25 · Content (AI) 15
 * It is a writing-quality and market-alignment score, NOT a prediction of any ATS outcome.
 */

const SECTION_PATTERNS: { key: string; label: string; re: RegExp; core: boolean }[] = [
  { key: "summary", label: "Summary", re: /^\s*(summary|profile|about( me)?|objective|professional summary)\b/im, core: true },
  { key: "experience", label: "Experience", re: /^\s*(experience|work experience|employment|professional experience|work history)\b/im, core: true },
  { key: "skills", label: "Skills", re: /^\s*(skills|technical skills|tech stack|core skills|technologies)\b/im, core: true },
  { key: "education", label: "Education", re: /^\s*(education|academics|qualifications)\b/im, core: true },
  { key: "projects", label: "Projects", re: /^\s*(projects|personal projects|key projects|side projects)\b/im, core: false },
  { key: "achievements", label: "Achievements", re: /^\s*(achievements|awards|accomplishments|certifications?)\b/im, core: false },
];

const STRONG_VERBS =
  "built,led,designed,shipped,launched,cut,reduced,increased,improved,scaled,architected,migrated,automated,optimized,optimised,owned,delivered,created,developed,implemented,drove,grew,saved,mentored,introduced,rebuilt,deployed,engineered,streamlined,accelerated,established,spearheaded,resolved,added,wrote,integrated".split(
    ",",
  );
const WEAK_PHRASES = ["responsible for", "worked on", "helped", "involved in", "assisted", "duties included", "tasked with", "participated in"];

export type ResumeMeasures = {
  words: number;
  sections: { key: string; label: string; present: boolean; core: boolean }[];
  bullets: number;
  quantified: number;
  strongVerb: number;
  weakPhrases: number;
  hasEmail: boolean;
  hasPhone: boolean;
  hasLinks: boolean;
};

export function measureResume(text: string): ResumeMeasures {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  // markdown headings count as section headings too
  const headingText = lines.map((l) => l.replace(/^#+\s*/, "").replace(/[:*_]/g, "")).join("\n");
  // a section counts only if it has real content (not just "[Degree, Institution, Year]" placeholders)
  const hasContent = (re: RegExp) => {
    const idx = lines.findIndex((l) => re.test(l.replace(/^#+\s*/, "").replace(/[:*_]/g, "")));
    if (idx < 0) return false;
    const inline = lines[idx].split(":").slice(1).join(":");
    const body = [inline, ...lines.slice(idx + 1, idx + 8)].join(" ").split(/\n#{1,2}\s/)[0];
    const next = lines.slice(idx + 1).findIndex((l) => /^#{1,2}\s/.test(l));
    const chunk = next >= 0 ? [inline, ...lines.slice(idx + 1, idx + 1 + next)].join(" ") : body;
    return chunk.replace(/\[[^\]]*\]/g, "").replace(/[^a-z0-9]/gi, "").length > 5;
  };
  const sections = SECTION_PATTERNS.map((p) => ({ key: p.key, label: p.label, core: p.core, present: p.re.test(headingText) && hasContent(p.re) }));
  // "Skills: a, b" inline also counts
  const skills = sections.find((s) => s.key === "skills")!;
  if (!skills.present && /^\s*skills\s*:/im.test(text)) skills.present = true;
  const bulletLines = lines.filter((l) => /^([-•*▪◦●]|\d+[.)])\s+/.test(l)).map((l) => l.replace(/^([-•*▪◦●]|\d+[.)])\s+/, ""));
  const quantified = bulletLines.filter((b) => /\d|%|₹|\$|\bx\b/i.test(b)).length;
  // "Backend Engineer, a fintech startup (2023–now): Built …" → judge the part after the role prefix
  const body = (b: string) => (/^[^:]{3,80}\)\s*:\s*/.test(b) || /^[^:]{3,60}:\s+/.test(b) ? b.slice(b.indexOf(":") + 1).trim() : b);
  const firstWord = (b: string) => (body(b).split(/[\s,(:]/)[0] ?? "").toLowerCase().replace(/[^a-z]/g, "");
  const strongVerb = bulletLines.filter((b) => STRONG_VERBS.some((v) => firstWord(b).startsWith(v.slice(0, Math.max(4, v.length - 2))))).length;
  const lower = text.toLowerCase();
  return {
    words: text.trim().split(/\s+/).length,
    sections,
    bullets: bulletLines.length,
    quantified,
    strongVerb,
    weakPhrases: WEAK_PHRASES.reduce((a, p) => a + (lower.split(p).length - 1), 0),
    hasEmail: /[\w.+-]+@[\w-]+\.[\w.]+/.test(text),
    hasPhone: /(\+?\d[\d\s-]{8,}\d)/.test(text),
    hasLinks: /(linkedin\.com|github\.com|https?:\/\/)/i.test(text),
  };
}

export type MarketSkill = { skill: string; jobs: number; youHave: boolean };

/** Skills most requested across the user's real hirist matches. */
export function marketSkills(jobSkills: string[][], mySkills: string[], top = 12): MarketSkill[] {
  const count = new Map<string, number>();
  for (const list of jobSkills) for (const s of new Set(list)) count.set(s, (count.get(s) ?? 0) + 1);
  const mine = new Set(mySkills.map((s) => s.toLowerCase()));
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, top)
    .map(([skill, jobs]) => ({ skill, jobs, youHave: mine.has(skill.toLowerCase()) }));
}

export type SectionReview = { key: string; label: string; score: number; issue: string; fix: string };
export type BulletFix = { before: string; after: string; why: string };

export type ResumeAnalysis = {
  score: number;
  parts: { key: string; label: string; weight: number; value: number; note: string; ai?: boolean }[];
  measures: ResumeMeasures;
  market: MarketSkill[];
  sections: SectionReview[];
  bulletFixes: BulletFix[];
  headline: string;
  ai: boolean;
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export async function analyseResume(text: string, profile: Profile, jobSkills: string[][]): Promise<ResumeAnalysis> {
  const m = measureResume(text);
  const market = marketSkills(jobSkills, profile.skills);

  let sections: SectionReview[] = [];
  let bulletFixes: BulletFix[] = [];
  let headline = "";
  let ai = false;
  if (hasLlm()) {
    try {
      const r = await llmJson<{ headline: string; sections: SectionReview[]; bulletFixes: BulletFix[] }>(
        `You are a senior tech recruiter reviewing a résumé for Indian tech roles. Be specific and honest.
Return {"headline": string (one-line overall diagnosis, <=16 words),
"sections": [{"key": "summary"|"experience"|"skills"|"education"|"projects"|"achievements", "label": string, "score": 0-10, "issue": string (<=18 words), "fix": string (<=22 words)}] for each section that exists,
"bulletFixes": [{"before": string (exact original bullet), "after": string (rewritten: strong verb + what + how + measurable result; if the number is unknown use a placeholder like [X%]; never invent facts), "why": string (<=10 words)}] for the 3-5 weakest bullets}.`,
        JSON.stringify({ resume: text.slice(0, 9000), targetSkillsInDemand: market.filter((s) => !s.youHave).map((s) => s.skill) }),
        5000,
      );
      const present = new Set(m.sections.filter((x) => x.present).map((x) => x.key));
      sections = (r.sections ?? [])
        .filter((s) => present.has(s.key)) // only rate sections that actually exist; missing ones count in Structure
        .map((s) => ({ ...s, score: Math.max(0, Math.min(10, Number(s.score) || 0)) }));
      bulletFixes = (r.bulletFixes ?? []).slice(0, 5);
      headline = r.headline ?? "";
      ai = true;
    } catch (e) {
      console.error("[resume] AI review failed:", (e as Error).message);
    }
  }

  const core = m.sections.filter((s) => s.core);
  const structure = (core.filter((s) => s.present).length + (m.sections.find((s) => s.key === "projects")?.present ? 1 : 0)) / (core.length + 1);
  const impact = m.bullets ? clamp01(m.quantified / m.bullets / 0.6) : 0; // 60%+ quantified bullets = full marks
  const language = m.bullets ? clamp01(m.strongVerb / m.bullets - 0.1 * m.weakPhrases) : 0;
  const top = market.slice(0, 10);
  const fit = top.length ? top.filter((s) => s.youHave).length / top.length : 0.5;
  const content = sections.length ? sections.reduce((a, s) => a + s.score, 0) / sections.length / 10 : 0.5;

  const parts = [
    { key: "structure", label: "Structure", weight: 20, value: structure, note: `${core.filter((s) => s.present).length}/${core.length} core sections${m.sections.find((s) => s.key === "projects")?.present ? " + projects" : ""}` },
    { key: "impact", label: "Impact", weight: 25, value: impact, note: m.bullets ? `${m.quantified}/${m.bullets} bullets have a number` : "no bullet points found" },
    { key: "language", label: "Language", weight: 15, value: language, note: m.bullets ? `${m.strongVerb}/${m.bullets} start with a strong verb${m.weakPhrases ? ` · ${m.weakPhrases} weak phrase${m.weakPhrases > 1 ? "s" : ""}` : ""}` : "—" },
    { key: "market", label: "Market fit", weight: 25, value: fit, note: top.length ? `${top.filter((s) => s.youHave).length}/${top.length} of the most-asked skills in your matches` : "no matches yet" },
    { key: "content", label: "Content (AI)", weight: 15, value: content, note: sections.length ? "AI section review, averaged" : "AI review unavailable", ai: true },
  ];
  const score = Math.round(parts.reduce((a, p) => a + p.weight * p.value, 0));
  return { score, parts, measures: m, market, sections, bulletFixes, headline, ai };
}

/** Rewrites the résumé in Markdown, keeping every fact; unknown metrics become [placeholders]. */
export async function rewriteResume(text: string, profile: Profile, a: ResumeAnalysis, targetTitle?: string): Promise<string> {
  if (!hasLlm()) throw new Error("Rewriting needs DIVYAM_API_KEY.");
  const res = await llm().chat.completions.create({
    model: MODEL,
    max_tokens: 8000,
    temperature: 0.3,
    messages: [
      {
        role: "system",
        content: `You rewrite tech résumés for the Indian market. Output ONLY the improved résumé in clean Markdown:
"# Name", a one-line headline, then "## Summary", "## Experience" (role, company, dates as ### lines, then "- " bullets), "## Projects" (if any), "## Skills" (grouped, comma-separated), "## Education".
Rules: keep every real fact, employer, date and number; NEVER invent employers, degrees, dates or metrics. Where a bullet needs a metric that isn't given, insert a placeholder like [X%] or [N users] for the candidate to fill.
Start bullets with strong verbs; lead with impact; 1–2 lines each. Weave in in-demand skills ONLY if the résumé shows evidence of them.
Do not include contact details (the candidate adds those). ${targetTitle ? `Tailor emphasis toward: ${targetTitle}.` : ""}`,
      },
      {
        role: "user",
        content: JSON.stringify({
          resume: text.slice(0, 10000),
          reviewerNotes: a.sections.map((s) => `${s.label}: ${s.issue} → ${s.fix}`),
          bulletFixes: a.bulletFixes,
          inDemandSkillsTheyHave: a.market.filter((s) => s.youHave).map((s) => s.skill),
          profileSummary: profile.summary,
        }),
      },
    ],
  });
  const md = (res.choices[0]?.message?.content ?? "").replace(/^```(?:markdown|md)?\s*|\s*```$/g, "").trim();
  if (md.length < 100) throw new Error("The rewrite came back empty. Try again.");
  return md;
}
