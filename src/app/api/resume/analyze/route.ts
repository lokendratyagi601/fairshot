import { NextResponse } from "next/server";
import { analyseResume } from "@/lib/resume";
import type { Profile } from "@/lib/types";

export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const { text, profile, jobSkills = [] } = (await req.json()) as { text: string; profile: Profile; jobSkills?: string[][] };
    if (!text || text.trim().length < 50) return NextResponse.json({ error: "Résumé text is too short to analyse." }, { status: 400 });
    return NextResponse.json(await analyseResume(text, profile, jobSkills));
  } catch (e) {
    console.error("[api/resume/analyze]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
