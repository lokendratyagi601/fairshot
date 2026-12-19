import { requireUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { speak } from "@/lib/elevenlabs";

export const maxDuration = 60;

export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  try {
    const { text } = (await req.json()) as { text?: string };
    if (!text?.trim()) return NextResponse.json({ error: "Nothing to read." }, { status: 400 });
    const audio = await speak(text);
    return new Response(audio.body, { headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
  } catch (e) {
    console.error("[api/voice/tts]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
