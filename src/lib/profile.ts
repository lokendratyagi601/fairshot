import "server-only";
import { callTool } from "./mcp";
import { hasLlm, llmJson } from "./llm";
import type { Profile } from "./types";

type SkillRow = { skill: string; jobs: number };
let topSkills: Promise<SkillRow[]> | null = null;
function getTopSkills() {
  topSkills ??= callTool<SkillRow[]>("list_reference_data", { type: "skills", limit: 500 }).catch((e) => {
    topSkills = null;
    throw e;
  });
  return topSkills;
}

/** Common shorthand → hirist's exact skill names (verified against list_reference_data). */
const ALIASES: Record<string, string> = {
  go: "Golang",
  "go lang": "Golang",
  k8s: "Kubernetes",
  js: "Javascript",
  ts: "TypeScript",
  postgres: "PostgreSQL",
  gcp: "Google Cloud Platform",
  "google cloud": "Google Cloud Platform",
  react: "React.js",
  reactjs: "React.js",
  node: "Node.js",
  nodejs: "Node.js",
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Map free-form skill names onto hirist's exact skill vocabulary (MCP list_reference_data). */
export async function normaliseSkills(raw: string[], text: string): Promise<string[]> {
  const vocab = await getTopSkills();
  const byLower = new Map(vocab.map((v) => [v.skill.toLowerCase(), v.skill]));
  const out = new Set<string>();
  const unresolved: string[] = [];
  for (const s0 of raw) {
    const s = ALIASES[s0.toLowerCase().trim()] ?? s0;
    const hit = byLower.get(s.toLowerCase().trim());
    if (hit) out.add(hit);
    else unresolved.push(s.trim());
  }
  // Ask hirist for close spellings of the rest (e.g. "Node" -> "Node.js", "Go" -> "Golang")
  await Promise.all(
    unresolved.slice(0, 12).map(async (s) => {
      if (s.length < 2) return;
      try {
        const rows = await callTool<SkillRow[]>("list_reference_data", { type: "skills", search: s, limit: 3 });
        // only accept a close spelling ("Node" -> "Node.js"), never a different skill that merely contains the word
        const low = s.toLowerCase();
        const best = rows.find((r) => {
          const k = r.skill.toLowerCase();
          return (
            k === low ||
            k.startsWith(low + " ") || // "Microservices" -> "Microservices Architecture"
            (k.startsWith(low) && k.length - low.length <= 4) || // "Node" -> "Node.js"
            (low.startsWith(k) && low.length - k.length <= 4)
          );
        });
        if (best && best.jobs >= 20) out.add(best.skill);
      } catch {
        /* ignore */
      }
    }),
  );
  // Also catch skills mentioned in the text that the extractor missed (common skills, whole-word match)
  for (const v of vocab.slice(0, 300)) {
    if (v.skill.length < 3) continue;
    if (new RegExp(`(^|[^a-z0-9])${esc(v.skill.toLowerCase())}([^a-z0-9]|$)`).test(text.toLowerCase())) out.add(v.skill);
  }
  return [...out];
}

function heuristicProfile(text: string): Omit<Profile, "skills"> & { skills: string[] } {
  const years = text.match(/(\d+(?:\.\d+)?)\+?\s*(?:years|yrs)/i);
  const ctc = text.match(/(\d+(?:\.\d+)?)\s*LPA/i);
  const cities = ["Bengaluru", "Bangalore", "Hyderabad", "Pune", "Mumbai", "Chennai", "Delhi", "Gurgaon", "Noida", "Kolkata", "Ahmedabad", "Kochi"];
  const found = cities.filter((c) => text.toLowerCase().includes(c.toLowerCase()));
  const first = text.split("\n")[0] ?? "";
  return {
    name: first.split(/[—\-|,]/)[0]?.trim().slice(0, 40) || "You",
    headline: first.split(/[—\-|]/)[1]?.split(",")[0]?.trim() || "Software Engineer",
    years: years ? parseFloat(years[1]) : null,
    city: found[0] ?? null,
    preferredCities: found.slice(1),
    expectedCtc: ctc ? parseFloat(ctc[1]) : null,
    skills: [],
    remoteOnly: false,
  };
}

export async function extractProfile(text: string): Promise<{ profile: Profile; via: "ai" | "heuristic" }> {
  let base: Profile;
  let via: "ai" | "heuristic" = "heuristic";
  if (hasLlm()) {
    try {
      base = await llmJson<Profile>(
        `You turn a techie's résumé or self-description into a structured job-search profile for the Indian tech market.
Return: {"name": string, "headline": string (current/target designation, short), "years": number|null (total experience),
"city": string|null (current city), "preferredCities": string[], "expectedCtc": number|null (expected salary in LPA),
"skills": string[] (concrete tech skills, tools, languages, frameworks; max 25; canonical names like "Python", "Kubernetes", "Spring Boot"),
"remoteOnly": boolean, "summary": string (one sentence: what makes this person distinctive)}`,
        text.slice(0, 12000),
      );
      via = "ai";
    } catch (e) {
      console.error("[profile] LLM extraction failed, using heuristic:", (e as Error).message);
      base = heuristicProfile(text);
    }
  } else base = heuristicProfile(text);
  const skills = await normaliseSkills(base.skills ?? [], text);
  return {
    via,
    profile: {
      name: base.name || "You",
      headline: base.headline || "Software Engineer",
      years: typeof base.years === "number" ? base.years : null,
      city: typeof base.city === "string" && base.city.trim() ? base.city.trim() : null,
      // the LLM occasionally returns nulls inside arrays; downstream scoring expects clean strings
      preferredCities: Array.isArray(base.preferredCities)
        ? base.preferredCities.filter((c): c is string => typeof c === "string" && !!c.trim())
        : [],
      expectedCtc: typeof base.expectedCtc === "number" ? base.expectedCtc : null,
      skills,
      remoteOnly: !!base.remoteOnly,
      summary: base.summary,
    },
  };
}
