import { requireUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { evaluateAnswer, type InterviewQuestion, type JobContext } from "@/lib/interview";
import type { Profile } from "@/lib/types";

export const maxDuration = 120;

export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  try {
    const { question, answer, profile, job, durationSec } = (await req.json()) as {
      question: InterviewQuestion;
      answer: string;
      profile: Profile;
      job: JobContext;
      durationSec?: number;
    };
    if (!question || !profile || !job?.title) return NextResponse.json({ error: "question, job and profile are required" }, { status: 400 });
    if (typeof answer !== "string" || answer.length > 8000) return NextResponse.json({ error: "Answer must be text under 8,000 characters." }, { status: 400 });
    if (!answer || answer.trim().split(/\s+/).length < 3)
      return NextResponse.json({ error: "Your answer is too short to evaluate. Say or type a bit more." }, { status: 400 });
    return NextResponse.json(await evaluateAnswer(question, answer, profile, job, durationSec));
  } catch (e) {
    console.error("[api/interview/evaluate]", e);
    return NextResponse.json({ error: e instanceof SyntaxError ? "Invalid request." : (e as Error).message }, { status: e instanceof SyntaxError ? 400 : 500 });
  }
}
