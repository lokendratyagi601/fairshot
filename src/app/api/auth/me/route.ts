import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { updateUser } from "@/lib/store";
import { mobileError, nameError } from "@/lib/validate";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;
  return NextResponse.json({ user });
}

/** Edit profile: first name, last name, mobile (email is the login id and stays fixed). */
export async function PATCH(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const b = (await req.json().catch(() => ({}))) as { firstName?: string; lastName?: string; mobile?: string };
  const patch = { firstName: String(b.firstName ?? user.firstName), lastName: String(b.lastName ?? user.lastName), mobile: String(b.mobile ?? user.mobile) };
  const fields: Record<string, string> = {};
  const f = nameError(patch.firstName, "First name");
  const l = nameError(patch.lastName, "Last name");
  const m = mobileError(patch.mobile);
  if (f) fields.firstName = f;
  if (l) fields.lastName = l;
  if (m) fields.mobile = m;
  if (Object.keys(fields).length) return NextResponse.json({ error: "Please fix the highlighted fields.", fields }, { status: 400 });
  return NextResponse.json({ user: await updateUser(user.id, patch) });
}
