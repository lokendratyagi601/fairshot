import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { addApplication, listApplications } from "@/lib/store";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;
  return NextResponse.json({ applications: await listApplications(user.id) });
}

/** Records an application in the user's FairShot tracker (no employer endpoint exists in the job data). */
export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const b = (await req.json().catch(() => ({}))) as { jobId?: number; title?: string; company?: string; fit?: number; note?: string };
  if (!Number.isInteger(b.jobId) || !b.title) return NextResponse.json({ error: "Missing job details." }, { status: 400 });
  const { application, created } = await addApplication(user.id, {
    jobId: b.jobId as number,
    title: String(b.title).slice(0, 200),
    company: String(b.company ?? "").slice(0, 200),
    fit: typeof b.fit === "number" ? b.fit : null,
    note: String(b.note ?? "").slice(0, 4000),
  });
  return NextResponse.json({ application, created }, { status: created ? 201 : 200 });
}
