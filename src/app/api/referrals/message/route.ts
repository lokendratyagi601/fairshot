import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { loadJob } from "@/lib/interview";
import { hasLlm, llm, MODEL } from "@/lib/llm";
import type { Employee } from "@/lib/referrals";
import type { Profile } from "@/lib/types";

export const maxDuration = 60;

/** Drafts a short, personal referral request. It is only a draft: FairShot never sends it. */
export async function POST(req: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const b = (await req.json().catch(() => ({}))) as { jobId?: number; employee?: Employee; profile?: Profile; resumeText?: string };
  if (!Number.isInteger(b.jobId) || !b.employee || !b.profile) return NextResponse.json({ error: "Missing details." }, { status: 400 });
  if (!Array.isArray(b.profile.skills)) return NextResponse.json({ error: "Missing details." }, { status: 400 });
  const job = await loadJob(b.jobId as number).catch(() => null);
  if (!job) return NextResponse.json({ error: "Couldn't load that job. Try again in a moment." }, { status: 502 });
  const e = b.employee;
  const p = b.profile;
  const first = (e.name || "there").split(" ")[0];
  // the sender is the person on the résumé; fall back to the account holder
  const me = (p.name && p.name !== "You" ? p.name : user.firstName).split(" ")[0];

  const fallback = () =>
    `Hi ${first},\n\nI'm ${me}, a ${p.headline}${p.years ? ` with ${p.years} years of experience` : ""}. I'm applying for the ${job.title} role at ${job.company} and my background in ${p.skills.slice(0, 3).join(", ")} lines up well with what the team needs.\n\nWould you be open to referring me, or pointing me to the right person? Happy to share my résumé and keep it brief.\n\nThanks so much,\n${me}`;

  if (!hasLlm()) return NextResponse.json({ message: fallback(), via: "template" });
  try {
    const res = await llm().chat.completions.create({
      model: MODEL,
      max_tokens: 3000,
      temperature: 0.6,
      messages: [
        {
          role: "system",
          content: `You write LinkedIn referral requests for Indian software engineers. Write ONE message from the candidate to the employee.
Rules: 70–110 words. Warm, direct, human; no clichés ("I hope this message finds you well", "I came across your profile"), no flattery, no emojis.
Open with their first name. Say who the candidate is in one line, then 1–2 specific, true achievements from the résumé that match the job.
Tailor the ask to the employee's role (engineer: ask for a referral or a quick word on the team; recruiter: ask whether the role is open and to route the profile; manager: ask for 10 minutes or a pointer).
Only use facts present in the input. If the employee is a sample/demo profile, still write normally but never claim a shared college, employer or prior contact.
End with an easy yes (offer to send the résumé) and sign off with the candidate's first name. Output only the message text.`,
        },
        {
          role: "user",
          content: JSON.stringify({
            candidate: { firstName: me, headline: p.headline, years: p.years, skills: p.skills.slice(0, 12), city: p.city },
            resumeExcerpt: (b.resumeText ?? "").slice(0, 3500),
            job: { title: job.title, company: job.company, skills: job.skills, description: (job.description ?? "").slice(0, 1500) },
            employee: { name: e.name, title: e.title, background: e.background, isSample: e.sample },
          }),
        },
      ],
    });
    const text = (res.choices[0]?.message?.content ?? "").trim();
    return NextResponse.json(text ? { message: text, via: "ai" } : { message: fallback(), via: "template" });
  } catch (err) {
    console.error("[api/referrals/message]", (err as Error).message);
    return NextResponse.json({ message: fallback(), via: "template" });
  }
}
