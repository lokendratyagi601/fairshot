import { requireUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { realityCheck } from "@/lib/reality";
import type { Profile } from "@/lib/types";

export const maxDuration = 120;

export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  try {
    const { profile, jobId, verdict = true } = (await req.json()) as { profile: Profile; jobId: number; verdict?: boolean };
    if (!profile || !jobId) return NextResponse.json({ error: "profile and jobId are required" }, { status: 400 });
    return NextResponse.json(await realityCheck(profile, Number(jobId), verdict));
  } catch (e) {
    console.error("[api/reality]", e);
    return NextResponse.json({ error: e instanceof SyntaxError ? "Invalid request." : (e as Error).message }, { status: e instanceof SyntaxError ? 400 : 500 });
  }
}
