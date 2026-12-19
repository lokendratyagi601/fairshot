import { NextResponse } from "next/server";
import { startSession } from "@/lib/auth";
import { createUser, DuplicateEmail } from "@/lib/store";
import { normEmail, type SignUpInput, signUpErrors } from "@/lib/validate";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Partial<SignUpInput>;
  const input: SignUpInput = {
    firstName: String(body.firstName ?? ""),
    lastName: String(body.lastName ?? ""),
    mobile: String(body.mobile ?? ""),
    email: normEmail(String(body.email ?? "")),
    password: String(body.password ?? ""),
    confirm: String(body.confirm ?? ""),
  };
  const errors = signUpErrors(input);
  if (Object.keys(errors).length) return NextResponse.json({ error: "Please fix the highlighted fields.", fields: errors }, { status: 400 });
  try {
    const user = await createUser(input);
    return startSession(NextResponse.json({ user }, { status: 201 }), user.id);
  } catch (e) {
    if (e instanceof DuplicateEmail) return NextResponse.json({ error: e.message, fields: { email: e.message } }, { status: 409 });
    console.error("[auth/signup]", e);
    return NextResponse.json({ error: "Couldn't create the account. Please try again." }, { status: 500 });
  }
}
