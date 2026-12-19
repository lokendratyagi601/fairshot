# FairShot: 3-minute demo script

**Setup before going on stage:** `npm run dev`, open http://localhost:3000, and check that both status pills are green. Run the sample persona once beforehand so the hirist answers are cached and fast.

---

**0:00 – The hook (20s)**
> "Every techie here has sent a résumé into a portal and heard nothing back. You don't know if you fit, who you're up against, or whether anyone will even read it. FairShot tells you your real odds *before* you apply, using real hirist data."

**0:20 – No PDF needed (20s)**
- *Optional voice opener:* click **🎙 Talk instead** and say ~20 s about yourself. ElevenLabs transcribes it and FairShot builds the profile.
- Or click **Use a sample persona**, then **Show my odds**.

**(alt) Paste a résumé**
- Click **Use a sample persona**, then **Show my odds**.
> "It reads the résumé and maps my skills onto hirist's exact skill vocabulary through the MCP. Then it searches live hirist jobs with several targeted queries. That's 200+ jobs, ranked with the *same* formula hirist uses internally."

**0:40 – Reality Check on the #1 job (60s)**
- **Recruiter score**: "This is how a recruiter's screen scores me: hirist's own candidate-ranking formula. I'm missing two must-haves."
- **You vs. the real applicant pool**: "Each dot is a *real* applicant to this job, anonymised and coloured by what the recruiter did. I'd rank #1 of the 50 strongest."
- **Will anyone reply?**: "But look: this company has acted on **8%** of 403 applications. 92% got silence."
- **Is the pay honest?**: "The band versus what the market pays for this skill."

**1:40 – The twist: Best odds (30s)**
- Click **Best odds** in the job list.
> "So FairShot re-ranks jobs by *fit × how often the company actually replies*. This job is a slightly lower fit, but this company replies to **93%** of applicants. That's where I apply first."

**2:10 – Next move + agent (40s)**
- Show the verdict, the gaps and the **tailored application note**, which leads with what's different about me. Click **▶ Listen** to hear the verdict (ElevenLabs).
- In **Ask hirist**, click "Which of my skills are most in demand right now, and which are rising?"
> "An agent with all 15 hirist MCP tools. You can watch it pick tools, even write SQL, live."

**2:50 – Close (10s)**
> "No PDFs into the void. Know your odds, apply where you'll be heard. FairShot, built on the hirist MCP."

---

### Submission form: suggested answers

- **Project name:** FairShot
- **One-line pitch:** Know your odds before you apply: fit, rank among real applicants, reply rates and honest pay. *(98 chars)*
- **Direction:** Where I stand
- **What it does (≤500):** Paste your résumé and FairShot ranks live hirist jobs by real fit. For each one it shows a Reality Check: how a recruiter's screen scores you, where you'd rank among the job's actual (anonymised) applicants, how often the company replies, whether the pay is fair against the market, and what the people who got shortlisted had. "Best odds" re-ranks jobs by fit × reply rate. An AI agent answers any market question using all 15 hirist tools.
- **How it uses the hirist MCP (≤300):** search_jobs, get_job, match_candidates_to_job (only_applicants), get_company funnels, skill_market_insights and list_reference_data power every number. We replicate hirist's published scoring so you're compared on the same scale as real applicants. The agent uses all 15 tools, including run_sql.
- **Other tools:** ElevenLabs (tick: enters the ElevenLabs track), Divyam.ai (tick), Other: Next.js, Tailwind, MCP TypeScript SDK
