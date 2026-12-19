import { NextResponse } from "next/server";
import { listTools } from "@/lib/mcp";
import { hasLlm, MODEL } from "@/lib/llm";

export async function GET() {
  let mcp: { ok: boolean; tools?: number; error?: string };
  try {
    mcp = { ok: true, tools: (await listTools()).length };
  } catch (e) {
    mcp = { ok: false, error: (e as Error).message };
  }
  return NextResponse.json({ mcp, llm: { configured: hasLlm(), model: MODEL } });
}
