import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { loadJob } from "@/lib/interview";
import { type Employee, REFERRAL_STATUSES, type ReferralStatus, sampleEmployees } from "@/lib/referrals";
import { listContacts, listReferrals, upsertReferral } from "@/lib/store";

/** People to ask at this job's company (samples + the user's own contacts) and the user's tracker for this job. */
export async function GET(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const jobId = Number(new URL(req.url).searchParams.get("jobId"));
  if (!Number.isInteger(jobId) || jobId <= 0) return NextResponse.json({ error: "Missing job." }, { status: 400 });
  try {
    const job = await loadJob(jobId);
    const company = job.company || "this company";
    const mine = await listContacts(user.id, company);
    const employees: Employee[] = [
      ...mine.map((c) => ({
        id: c.id,
        name: c.name,
        title: c.title || "Employee",
        company,
        kind: c.kind,
        background: c.note || "Added by you",
        why: "Someone you know or found yourself: personal connections get the most replies.",
        linkedin: c.linkedin,
        sample: false,
      })),
      ...sampleEmployees(company, job.title, job.skills ?? []),
    ];
    const records = await listReferrals(user.id, jobId);
    return NextResponse.json({ job: { id: jobId, title: job.title, company }, employees, records });
  } catch (e) {
    console.error("[api/referrals]", e);
    return NextResponse.json({ error: "Couldn't load this job right now. Please try again." }, { status: 502 });
  }
}

/** Create or update the tracker entry for one person on one job (never duplicated). */
export async function PUT(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const b = (await req.json().catch(() => ({}))) as {
    jobId?: number;
    jobTitle?: string;
    company?: string;
    employee?: Pick<Employee, "id" | "name" | "title" | "linkedin" | "sample">;
    status?: ReferralStatus;
    message?: string;
  };
  if (!Number.isInteger(b.jobId) || !b.employee?.id || !b.employee.name) return NextResponse.json({ error: "Missing details." }, { status: 400 });
  if (!REFERRAL_STATUSES.includes(b.status as ReferralStatus)) return NextResponse.json({ error: "Unknown status." }, { status: 400 });
  const rec = await upsertReferral(user.id, {
    jobId: b.jobId as number,
    jobTitle: String(b.jobTitle ?? "").slice(0, 200),
    company: String(b.company ?? "").slice(0, 200),
    employeeId: String(b.employee.id).slice(0, 120),
    employeeName: String(b.employee.name).slice(0, 120),
    employeeTitle: String(b.employee.title ?? "").slice(0, 120),
    linkedin: String(b.employee.linkedin ?? "").slice(0, 300),
    sample: !!b.employee.sample,
    status: b.status as ReferralStatus,
    message: String(b.message ?? "").slice(0, 3000),
  });
  return NextResponse.json({ record: rec });
}
