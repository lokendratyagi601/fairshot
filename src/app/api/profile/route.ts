import { requireUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { extractProfile } from "@/lib/profile";
import { ResumeFileError, resumeFileToText } from "@/lib/resumeFile";

export const maxDuration = 120;

/** Accepts JSON { text } or multipart form-data with a `file` (PDF / JPG / PNG / WebP / TXT). */
export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  try {
    let text: string;
    let source: "paste" | "pdf" | "image" | "text" = "paste";
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
      ({ text, source } = await resumeFileToText(file));
    } else {
      text = ((await req.json()) as { text?: string }).text ?? "";
    }
    if (text.trim().length < 30)
      return NextResponse.json({ error: "Paste a bit more about yourself (at least a few lines)." }, { status: 400 });
    return NextResponse.json({ ...(await extractProfile(text)), source, text });
  } catch (e) {
    if (e instanceof ResumeFileError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("[api/profile]", e);
    return NextResponse.json({ error: e instanceof SyntaxError ? "Invalid request." : (e as Error).message }, { status: e instanceof SyntaxError ? 400 : 500 });
  }
}
