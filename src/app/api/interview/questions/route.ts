import { requireUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { generateQuestions, loadJob, type JobContext } from "@/lib/interview";
import type { Profile } from "@/lib/types";

export const maxDuration = 120;

export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  try {
    const { profile, resumeText = "", jobId, role, count = 4 } = (await req.json()) as {
      profile: Profile;
      resumeText?: string;
      jobId?: number;
      role?: string;
      count?: number;
    };
    if (!profile) return NextResponse.json({ error: "profile is required" }, { status: 400 });
    const job: JobContext = jobId ? await loadJob(jobId) : { title: role?.trim() || profile.headline };
    const questions = await generateQuestions(profile, resumeText, job, Math.max(2, Math.min(6, count)));
    if (!questions.length) throw new Error("Couldn't generate questions. Try again.");
    return NextResponse.json({ job, questions });
  } catch (e) {
    console.error("[api/interview/questions]", e);
    return NextResponse.json({ error: e instanceof SyntaxError ? "Invalid request." : (e as Error).message }, { status: e instanceof SyntaxError ? 400 : 500 });
  }
}
