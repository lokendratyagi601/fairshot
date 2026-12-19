import { requireUser } from "@/lib/auth";
import { NextResponse } from "next/server";
import { callTool, listTools } from "@/lib/mcp";
import { hasLlm, MODEL } from "@/lib/llm";
import { hasVoice } from "@/lib/elevenlabs";

export async function GET() {
  const user = await requireUser();
  if (user instanceof Response) return user;
  let mcp: { ok: boolean; tools?: number; error?: string };
  try {
    mcp = { ok: true, tools: (await listTools()).length };
  } catch (e) {
    console.error("[api/status] job data service", (e as Error).message);
    mcp = { ok: false, error: "Job data service unavailable." };
  }
  let dataset: Record<string, string> | null = null;
  try {
    dataset = await callTool<Record<string, string>>("list_reference_data", { type: "dataset_info" });
  } catch {
    /* optional */
  }
  return NextResponse.json({
    dataset: dataset && { jobs: +dataset.jobs, applications: +dataset.applications, companies: +dataset.hiring_companies, candidates: +dataset.candidates },
    mcp, llm: { configured: hasLlm(), model: MODEL }, voice: { configured: hasVoice() } });
}
