import { requireUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { analyseResume, rewriteResume, type ResumeAnalysis } from "@/lib/resume";
import type { Profile } from "@/lib/types";

export const maxDuration = 180;

/** Rewrites the résumé, then re-scores the new version with the same formula (honest before/after). */
export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  try {
    const { text, profile, analysis, jobSkills = [], targetTitle } = (await req.json()) as {
      text: string;
      profile: Profile;
      analysis: ResumeAnalysis;
      jobSkills?: string[][];
      targetTitle?: string;
    };
    if (!text || !analysis) return NextResponse.json({ error: "text and analysis are required" }, { status: 400 });
    const markdown = await rewriteResume(text, profile, analysis, targetTitle);
    const after = await analyseResume(markdown, profile, jobSkills);
    return NextResponse.json({ markdown, after, placeholders: (markdown.match(/\[[^\]]{1,30}\]/g) ?? []).length });
  } catch (e) {
    console.error("[api/resume/rewrite]", e);
    return NextResponse.json({ error: e instanceof SyntaxError ? "Invalid request." : (e as Error).message }, { status: e instanceof SyntaxError ? 400 : 500 });
  }
}
