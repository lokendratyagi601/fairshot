import { NextResponse } from "next/server";
import { extractProfile } from "@/lib/profile";

export async function POST(req: Request) {
  try {
    const { text } = (await req.json()) as { text?: string };
    if (!text || text.trim().length < 30)
      return NextResponse.json({ error: "Paste a bit more about yourself (at least a few lines)." }, { status: 400 });
    return NextResponse.json(await extractProfile(text));
  } catch (e) {
    console.error("[api/profile]", e);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
