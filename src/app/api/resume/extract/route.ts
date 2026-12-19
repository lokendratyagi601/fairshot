import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { ResumeFileError, resumeFileToText } from "@/lib/resumeFile";

export const maxDuration = 120;

/** Step 1 of the upload flow: validate + read the file into text. No analysis happens here. */
export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    const { text, source } = await resumeFileToText(file);
    return NextResponse.json({ text, source, filename: file.name, bytes: file.size });
  } catch (e) {
    if (e instanceof ResumeFileError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("[api/resume/extract]", e);
    return NextResponse.json({ error: "Couldn't read that file. Please try again." }, { status: 500 });
  }
}
