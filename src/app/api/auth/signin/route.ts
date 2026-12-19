import { NextResponse } from "next/server";
import { startSession } from "@/lib/auth";
import { verifyLogin } from "@/lib/store";
import { normEmail } from "@/lib/validate";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  const email = normEmail(String(body.email ?? ""));
  const password = String(body.password ?? "");
  if (!email || !password) return NextResponse.json({ error: "Enter your email and password." }, { status: 400 });
  const user = await verifyLogin(email, password);
  if (!user) return NextResponse.json({ error: "Email or password is incorrect." }, { status: 401 });
  return startSession(NextResponse.json({ user }), user.id);
}
