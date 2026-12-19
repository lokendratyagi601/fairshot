import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { type EmployeeKind, KIND_LABEL, linkedinError } from "@/lib/referrals";
import { addContact, DuplicateContact } from "@/lib/store";
import { nameError } from "@/lib/validate";

/** Add a real person you found yourself. Only their public LinkedIn profile URL is stored; nothing is scraped. */
export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const b = (await req.json().catch(() => ({}))) as { company?: string; name?: string; title?: string; kind?: EmployeeKind; linkedin?: string };
  const fields: Record<string, string> = {};
  const n = nameError(String(b.name ?? ""), "Name");
  const l = linkedinError(String(b.linkedin ?? ""));
  if (n) fields.name = n;
  if (l) fields.linkedin = l;
  if (!b.company) fields.company = "Missing company.";
  if (Object.keys(fields).length) return NextResponse.json({ error: Object.values(fields)[0], fields }, { status: 400 });
  try {
    const contact = await addContact(user.id, {
      company: String(b.company),
      name: String(b.name).trim(),
      title: String(b.title ?? "").trim().slice(0, 100),
      kind: (Object.keys(KIND_LABEL) as EmployeeKind[]).includes(b.kind as EmployeeKind) ? (b.kind as EmployeeKind) : "other",
      linkedin: String(b.linkedin).trim(),
      note: "",
    });
    return NextResponse.json({ contact }, { status: 201 });
  } catch (e) {
    if (e instanceof DuplicateContact) return NextResponse.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
