import { NextResponse } from "next/server";
import { clearSession, sessionToken } from "@/lib/auth";
import { deleteSession } from "@/lib/store";

export async function POST() {
  const token = await sessionToken();
  if (token) await deleteSession(token); // invalidate server-side, not just the cookie
  return clearSession(NextResponse.json({ ok: true }));
}
