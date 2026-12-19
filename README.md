# FairShot — know your odds before you apply

> Paste your résumé. See your **real odds** on every tech job — computed from real hirist data, not vibes.

Built for **hirist Techground** (19 Dec 2026). Directions: *Where I stand* + *Jobs that fit* + *Honest from the start*.

---

## The problem

Job search today = send a PDF into a portal, then silence. You never know:
- whether you actually fit, or just matched a keyword,
- how you compare to the 190 other people who applied,
- whether this company ever replies to anyone,
- whether the salary is fair, or a lowball you'll discover in round five.

## What FairShot does

| Step | What you see | Where the data comes from (hirist MCP) |
|---|---|---|
| **1. Paste or upload résumé** (PDF, JPG, PNG, WebP; drag and drop) | A structured profile: skills, years, city, expected CTC | PDF text via `pdf-parse`, images transcribed by the vision model, then LLM extraction → skills normalised to hirist's exact skill names via `list_reference_data` |
| **Voice (optional)** | 🎙 "Talk instead" of uploading a PDF, and ▶ listen to your verdict. Words appear **live** while you speak; stopping never submits. Hidden until `ELEVENLABS_API_KEY` is set | Browser SpeechRecognition (live preview) → ElevenLabs Scribe (final transcript) + TTS |
| **AI mock interview** | Questions from the real job + your résumé, spoken by ElevenLabs. Record → Stop → review/edit → **Record more** (appends a new paragraph) → **Show my answers**. Scored on relevance, depth, clarity, communication, plus measured pace and filler words | `get_job` + LLM + ElevenLabs Scribe/TTS |
| **Accounts** | Sign up (first/last name, +91 mobile, email, password), sign in, log out, My account, Edit profile. Sessions survive refresh; every API is protected | scrypt-hashed passwords, httpOnly session cookie (hashed server-side), JSON store in `.data/` |
| **Saved résumés** | Upload → confirm → **Check my odds** (never automatic). Each analysed résumé is saved to your account; pick one later and **Move with this résumé**. The **×** on a card (shown on hover, always visible on touch screens) removes it from your account at once | per-user store, no re-upload or re-extraction |
| **Apply + tracker** | **Apply** → note → **Applied ✓**, persisted per user, duplicates refused, listed under My applications | Honest: the job data has no employer apply link, so nothing is sent to employers; FairShot tracks it |
| **Get referral** | Next to Apply on every job: people at that company (filters: engineers, recruiters, alumni, others; search), an AI-drafted referral request from your résumé + the job (edit, copy, rewrite), and a simple tracker: Identified → Message drafted → Contacted → Replied → Referral received | **Sample people are clearly labelled demo data**; their LinkedIn button opens a LinkedIn people search, never a made-up profile. Add real contacts with a validated LinkedIn URL. Nothing is sent automatically |
| **Ask FairShot (floating AI)** | A glossy launcher bottom-right opens a compact chat (near full-screen on phones). Enter to send, Shift+Enter for a new line, typing indicator, Retry on errors; the conversation survives closing, tab switches and Home | Same agent, prompts and SSE backend as before, now in a floating window |
| **Ranking: Skills match vs Shortlist potential** | *Skills match* = the fit score (skills, experience, location, pay, role). *Shortlist potential* = an estimate combining fit, your rank among the job's real applicants and how often the company moves applicants forward. Subtitles + ⓘ tooltips (tap on mobile); no probability is claimed | unchanged ranking logic |
| **Themes** | Light · Dark · Aurora, remembered across visits, no flash on load, reduced-motion aware | CSS variables + `data-theme` |
| **2. Jobs that fit** | ~30 active jobs ranked by a 0–100 fit score, with the reasons | Several targeted `search_jobs` calls, scored with hirist's own `match_jobs_to_candidate` formula (skills 45 / exp 20 / location 15 / pay 12 / role 8) |
| **3. Reality Check** (per job) | **Recruiter score**: how a recruiter's screen ranks you | `get_job` + hirist's `match_candidates_to_job` formula (skills 35 / must-haves 20 / exp 20 / location 13 / pay 12) |
| | **You vs real applicants**: your rank among the actual applicant pool, with each (anonymised) applicant coloured by what the recruiter did | `match_candidates_to_job(only_applicants=true)` |
| | **Will anyone reply?**: % of applications that heard back / moved forward / were rejected / got silence, for this job and the company | `get_job` + `get_company` application funnels |
| | **Is the pay honest?**: job band vs the market's average max and candidates' median/p75 ask | `skill_market_insights` |
| | **What got people shortlisted**: skills the applicants who moved forward had, ✓/✗ against yours | applicant pool × recruiter outcomes |
| | **Verdict + next move**: Apply now / Stretch / Skip, gaps to close, a tailored application note | LLM (Divyam), grounded *only* in the numbers above |
| **Where you stand** | Summary across your top jobs: strong fits, your average standing vs real applicants, average company reply rate, most-missed must-have, and a one-click ★ best bet | Aggregated Reality Checks |
| **Best odds** | Re-ranks jobs by fit × the company's real reply rate. Each card shows your rank and reply % at a glance (prefetched for the top 10) | Reality Check data, no LLM cost |
| **4. Ask hirist** | A chat agent that answers anything ("Which skills pay more in Bangalore backend roles?") and shows every tool call live | LLM tool-calling over **all 15 hirist MCP tools**, including `run_sql` |

**Key idea:** we score *you* with the exact formula hirist uses to rank real applicants, so your number is directly comparable to the real people who applied.

## Privacy

- No real candidate data is shown. Applicants appear only as anonymous dots (score + recruiter outcome). The agent is told never to reveal individuals.
- Your résumé stays in your browser session and is sent only to the LLM to extract a profile. Nothing is stored.
- Secrets live in `.env.local`, which git ignores.

## Architecture

```
Browser (Next.js React UI)
   │  /api/profile   /api/jobs   /api/reality   /api/agent (SSE)   /api/status
   ▼
Next.js route handlers (Node)
   ├── src/lib/mcp.ts       hirist MCP client (Streamable HTTP, Bearer key, retry + 10-min cache)
   ├── src/lib/profile.ts   résumé → profile (LLM + heuristic fallback) → hirist skill names
   ├── src/lib/matching.ts  multi-query search_jobs → dedupe → fit score
   ├── src/lib/score.ts     hirist's published scoring formulas, funnel stats
   ├── src/lib/reality.ts   parallel MCP calls → Reality Check → LLM verdict (rule-based fallback)
   └── src/lib/llm.ts       Divyam (OpenAI-compatible router) via the OpenAI SDK
         │                                   │
         ▼                                   ▼
   hirist MCP (15 read-only tools)     Divyam LLM router (divyam-as/claude-opus-5-5)
```

Graceful degradation: without an LLM key, profile extraction, matching and every Reality Check number still work. Only the AI verdict and the chat agent need the key.

## Run locally

Requirements: Node 20.9+.

```bash
cd app
npm install
cp .env.example .env.local      # then fill in the values below
npm run dev                     # http://localhost:3000
node --env-file=.env.local scripts/check-integrations.mjs   # verifies Divyam + hirist MCP, lists tools
```

### Environment variables

| Variable | Required | What it is |
|---|---|---|
| `HIRIST_MCP_URL` | yes | `https://www.hirist.com/hiristTechground/mcp` |
| `HIRIST_MCP_TOKEN` | yes | Your personal key from the Techground brief page (`tg_…`). Never commit it. |
| `DIVYAM_API_KEY` | for AI features | From console.preview.divyam.ai → API Keys |
| `DIVYAM_BASE_URL` | no | Default `https://api.preview.divyam.ai/v1` |
| `DIVYAM_MODEL` | no | Default `divyam-as/claude-opus-5-5` |
| `FAIRSHOT_DATA_DIR` | no | Where the demo database lives (default `./.data`, git-ignored) |
| `ELEVENLABS_API_KEY` | optional | Enables voice intake + spoken verdict |
| `ELEVENLABS_VOICE_ID`, `ELEVENLABS_TTS_MODEL`, `ELEVENLABS_STT_MODEL` | no | Defaults: a premade voice, `eleven_flash_v2_5`, `scribe_v1` |

## Deploy

It's a standard Next.js app. On Vercel: import the repo, set the root directory to `app`, add the env vars above, and deploy. Any Node host works with `npm run build && npm start`.

## Tech stack

Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · TypeScript · `@modelcontextprotocol/sdk` · `openai` SDK → Divyam · hirist MCP.

## Testing results (19 Dec, against the live hirist MCP)

| Check | Result |
|---|---|
| `scripts/check-integrations.mjs`: hirist MCP connect + list tools | ✅ 15 tools |
| `/api/status` | ✅ MCP ok, 15 tools |
| `/api/profile` (sample persona, heuristic mode) | ✅ 22 skills mapped to hirist names, 4.5 yrs, Bengaluru, 30 LPA, <0.5 s |
| `/api/jobs` | ✅ 216 unique active jobs searched, top 30 ranked (top fit 90), ~1.5 s |
| `/api/reality` (job with 191 applicants) | ✅ score 86, 50 applicants ranked, funnels + market pay, 4 MCP calls |
| UI end to end in Chrome: landing → matches → Reality Check → Best odds toggle | ✅ no console errors after a fix to the chat effect |
| `tsc --noEmit`, `eslint` | ✅ clean |
| Divyam LLM connectivity (`check-integrations`) | ✅ `divyam-as/claude-opus-5-5` replied |
| AI profile parse | ✅ 23 skills, AI summary, ~5 s. Fixed: no skills invented by fuzzy matching |
| AI verdict | ✅ grounded in the numbers, ~12 s. Fixed: Divyam counts reasoning tokens toward `max_tokens`, so the budget was raised to 4000 (was truncating) |
| Agent ("Which companies hiring for my stack actually reply?") | ✅ chose `describe_schema` + `run_sql` on its own and returned a reply-rate table, ~35–60 s |
| Browser console during the full AI flow | ✅ no errors |
| ElevenLabs TTS (`/api/voice/tts`) | ✅ 200, 330 KB MP3 in 1.9 s; ▶ Listen plays in Chrome with no console errors |
| ElevenLabs STT (`/api/voice/stt`) | ✅ near-verbatim transcript in 1.7 s, then profile extraction (e.g. "Go" → Golang via aliases) |
| Résumé upload (API + Chrome UI) | ✅ 2-page LibreOffice PDF, 3-page Chrome PDF, Ghostscript PDF and owner-encrypted PDF (~3 s) · ✅ JPG (~11 s, vision) · ✅ JPG renamed to .pdf detected by bytes · ✅ password-locked, scanned, corrupt, >8 MB and .docx files → specific messages · ✅ upload → profile → jobs → Reality Check end to end in the UI |
| Accounts (UI + API) | ✅ field validation (letters stripped from mobile, must start 6–9, 10 digits; email format; password rules; mismatch) · ✅ duplicate email → 409 · ✅ wrong password → 401 · ✅ refresh keeps session · ✅ logout invalidates the token server-side (old cookie → 401) · ✅ all APIs 401 when signed out · ✅ no plaintext password on disk · ✅ second user can't read/delete the first user's résumé (404) |
| Journey (Chrome) | ✅ sign up → Home → upload PDF → "uploaded and read ✓" with no auto-navigation → Check my odds → jobs → Apply → Applied ✓ (card + panel) → refresh → Move with this résumé → Applied ✓ still shown · ✅ JPG same flow · ✅ Edit profile persists · ✅ Light/Dark/Aurora on every tab · ✅ 390 px mobile width, no horizontal scroll · ✅ tab switch paints in 33–47 ms (dev build) · ✅ no "hirist" in visible text on any tab |
| Get referral (Chrome + API) | ✅ opens for the right job/company · ✅ search (name, role, category) and filters · ✅ message generated from résumé + job, editable, Copy passes the edited text · ✅ status auto-moves to "Message drafted"; "I sent it" → Contacted; persists after refresh · ✅ one record per user + job + person · ✅ invalid LinkedIn URL rejected (client + server), duplicate contact → 409 · ✅ second user sees none of the first user's contacts or statuses · ✅ Light / Dark / Aurora |
| Bug fixed: upload "failed" | Root cause: live hirist jobs with `cities: null` crashed `/api/jobs` (500) right after a successful upload. Scoring is now null-safe; re-tested with a live result set that contains 2 null-city jobs |
| Recording flow (Chrome, mic simulated with ElevenLabs-spoken audio) | ✅ live words during recording · ✅ Stop keeps text, no submit · ✅ Scribe replaces the live draft · ✅ Record more appends as a new paragraph · ✅ manual edits kept · ✅ only "Show my answers" submits (44-word answer evaluated) · ✅ mic denied → clear message. A real microphone wasn't tested by the developer agent |

Re-run the checks: `node --env-file=.env.local scripts/check-integrations.mjs`

## Known limitations

- The 🎙 mic flow was tested through the API with real speech audio. Browser recording itself was not automated (it needs a real microphone); try it once before the demo.
- The phone-sized layout hasn't been visually verified. It uses responsive single-column breakpoints.

- Demo authentication: no email/OTP verification, and the JSON store suits a single server (local or a VM). On serverless hosting (e.g. Vercel) the filesystem isn't persistent: swap `src/lib/store.ts` for a database before deploying there.
- Suggested referral people are illustrative (no employee directory exists in the data). The dialog says so in one line under the list, and **Find on LinkedIn** searches LinkedIn for the real people in that role; no fake profile URLs are ever shown. Real contacts are the ones you add yourself.
- Apply is tracked in FairShot only. The job data has no employer application endpoint, so FairShot never claims an application reached an employer.
- Live preview while speaking uses the browser's SpeechRecognition (Chrome / Edge / Safari; audio goes to the browser vendor's recogniser). In Firefox the words appear when you stop. The final text always comes from ElevenLabs Scribe.
- Word (.docx) files aren't supported. Save as PDF.
- Scanned (image-only) PDFs aren't OCR'd. Upload them as JPG/PNG instead, and the vision model reads them.

- The agent can take 30–60 s on broad questions (multiple tool rounds). The live tool trace keeps it transparent.

- hirist scores at most 50 applicants per job, so the rank is among the 50 strongest; the rest match fewer must-haves.
- The dataset runs to 15 Dec 2026, and new jobs often have no recruiter actions yet. For those, use the company funnel.
- The "Role" part of the fit score uses title/headline overlap, because a pasted résumé has no hirist functional-area id.
- Read-only: FairShot can't apply on your behalf.
