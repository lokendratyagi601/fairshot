import { requireUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { transcribe } from "@/lib/elevenlabs";

export const maxDuration = 60;

export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  try {
    const form = await req.formData();
    const audio = form.get("audio");
    if (!(audio instanceof Blob) || audio.size < 1000) return NextResponse.json({ error: "No audio recorded." }, { status: 400 });
    if (audio.size > 20 * 1024 * 1024) return NextResponse.json({ error: "Recording is too long." }, { status: 400 });
    const text = await transcribe(audio, audio instanceof File ? audio.name : "voice.webm");
    if (text.length < 20) return NextResponse.json({ error: "Couldn't hear enough. Try speaking for 20–40 seconds." }, { status: 400 });
    return NextResponse.json({ text });
  } catch (e) {
    console.error("[api/voice/stt]", e);
    return NextResponse.json({ error: e instanceof SyntaxError ? "Invalid request." : (e as Error).message }, { status: e instanceof SyntaxError ? 400 : 500 });
  }
}
