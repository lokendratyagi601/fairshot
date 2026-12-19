import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { deleteResume, getResume } from "@/lib/store";

export async function GET(_req: Request, ctx: RouteContext<"/api/resumes/[id]">) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const r = await getResume(user.id, (await ctx.params).id);
  if (!r) return NextResponse.json({ error: "Résumé not found." }, { status: 404 });
  return NextResponse.json({ resume: r });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/resumes/[id]">) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const ok = await deleteResume(user.id, (await ctx.params).id);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Résumé not found." }, { status: 404 });
}
