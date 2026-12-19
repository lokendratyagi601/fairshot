import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createSession, type PublicUser, SESSION_DAYS, userForToken } from "./store";

export const SESSION_COOKIE = "fairshot_session";

export async function currentUser(): Promise<PublicUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? userForToken(token) : null;
}

export async function sessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

/** Use at the top of every protected route: `const user = await requireUser(); if (user instanceof Response) return user;` */
export async function requireUser(): Promise<PublicUser | NextResponse> {
  const u = await currentUser();
  return u ?? NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
}

export async function startSession(res: NextResponse, userId: string) {
  const { token, expires } = await createSession(userId);
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
    maxAge: SESSION_DAYS * 86400,
  });
  return res;
}

export function clearSession(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}
