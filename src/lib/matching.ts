import "server-only";
import { callTool } from "./mcp";
import { scoreJobForProfile } from "./score";
import type { JobRow, MatchedJob, Profile } from "./types";

type SearchRes = { results: JobRow[]; has_more: boolean };

/**
 * Pull a broad candidate set of active jobs from hirist via several targeted search_jobs calls
 * (skill pairs + headline text), then rank them with hirist's own fit formula.
 */
export async function matchJobs(profile: Profile): Promise<{ jobs: MatchedJob[]; searched: number; strong: number; calls: string[] }> {
  const skills = profile.skills.slice(0, 6);
  const base: Record<string, unknown> = { status: "active", limit: 30 };
  if (profile.years != null) base.experience_years = profile.years;
  if (profile.remoteOnly) base.work_mode = "Remote";
  else if (profile.city) base.city = profile.city;

  const queries: Record<string, unknown>[] = [];
  for (let i = 0; i < Math.min(skills.length, 4); i++)
    for (let j = i + 1; j < Math.min(skills.length, 4); j++) queries.push({ ...base, skills: [skills[i], skills[j]] });
  skills.slice(0, 3).forEach((s) => queries.push({ ...base, skills: [s] }));
  if (profile.headline) queries.push({ ...base, query: profile.headline.slice(0, 80) });
  // preferred cities widen the net
  for (const c of profile.preferredCities.slice(0, 2)) if (skills[0]) queries.push({ ...base, city: c, skills: [skills[0]] });

  const calls: string[] = [];
  const results = await Promise.all(
    queries.map(async (q) => {
      calls.push(`search_jobs ${JSON.stringify(q)}`);
      try {
        return (await callTool<SearchRes>("search_jobs", q)).results ?? [];
      } catch (e) {
        // unknown city etc. → retry without city
        if ("city" in q) {
          const { city: _c, ...rest } = q;
          void _c;
          try {
            return (await callTool<SearchRes>("search_jobs", rest)).results ?? [];
          } catch {
            return [];
          }
        }
        console.error("[matching]", (e as Error).message);
        return [];
      }
    }),
  );
  const byId = new Map<number, JobRow>();
  for (const r of results.flat()) byId.set(r.id, r);
  const scored = [...byId.values()]
    .map((j) => scoreJobForProfile(j, profile))
    .sort((a, b) => b.fit - a.fit || b.posted_on.localeCompare(a.posted_on));
  return { jobs: scored.slice(0, 30), searched: byId.size, strong: scored.filter((j) => j.fit >= 75).length, calls };
}
