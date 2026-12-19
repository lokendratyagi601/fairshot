import { NextResponse } from "next/server";
import { matchJobs } from "@/lib/matching";
import type { Profile } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const { profile } = (await req.json()) as { profile: Profile };
    if (!profile?.skills?.length) return NextResponse.json({ error: "Add at least one skill." }, { status: 400 });
    return NextResponse.json(await matchJobs(profile));
  } catch (e) {
    console.error("[api/jobs]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
