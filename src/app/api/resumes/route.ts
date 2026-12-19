import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { listResumes, type SavedResume, saveResume } from "@/lib/store";
import type { Profile } from "@/lib/types";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;
  return NextResponse.json({ resumes: await listResumes(user.id) });
}

export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const b = (await req.json().catch(() => ({}))) as { filename?: string; source?: SavedResume["source"]; text?: string; profile?: Profile };
  if (typeof b.text !== "string" || b.text.trim().length < 30 || !b.profile || typeof b.profile !== "object" || !Array.isArray(b.profile.skills)) return NextResponse.json({ error: "Nothing to save yet." }, { status: 400 });
  const sources = ["pdf", "image", "text", "paste", "voice"] as const;
  const doc = await saveResume(user.id, {
    filename: String(b.filename || "Pasted résumé").slice(0, 120),
    source: sources.includes(b.source as (typeof sources)[number]) ? (b.source as SavedResume["source"]) : "paste",
    text: b.text.slice(0, 60_000),
    profile: b.profile,
  });
  return NextResponse.json({ resume: { id: doc.id, filename: doc.filename, savedAt: doc.savedAt } });
}
