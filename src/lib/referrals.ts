/**
 * Referral discovery. There is no employee directory in the job data, so FairShot shows a few
 * clearly-labelled SAMPLE people per company (generated deterministically from the company name, so
 * they're stable across visits) plus any real contacts the user adds with their own LinkedIn URL.
 * Sample people never get a fabricated profile URL: their LinkedIn button opens a LinkedIn people
 * search for that role at that company.
 */
export type EmployeeKind = "engineer" | "recruiter" | "alumni" | "other";
export type Employee = {
  id: string; // stable: "s-<company>-<n>" for samples, contact uuid for user-added
  name: string;
  title: string;
  company: string;
  kind: EmployeeKind;
  background: string;
  why: string;
  linkedin: string; // validated profile URL (user-added) or a LinkedIn people-search URL (samples)
  sample: boolean;
};

export const REFERRAL_STATUSES = ["Identified", "Message drafted", "Contacted", "Replied", "Referral received"] as const;
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];

export const KIND_LABEL: Record<EmployeeKind, string> = {
  engineer: "Engineers",
  recruiter: "Recruiters",
  alumni: "Alumni (demo)",
  other: "Others",
};

/** Accepts only public LinkedIn profile URLs: https://(www.|in.)linkedin.com/in/<handle> */
export const LINKEDIN_RE = /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]{3,100}\/?$/;
export function linkedinError(url: string): string | null {
  const u = url.trim();
  if (!u) return "LinkedIn URL is required.";
  if (!LINKEDIN_RE.test(u)) return "Use a LinkedIn profile URL like https://www.linkedin.com/in/their-name";
  return null;
}

export const linkedinSearch = (company: string, role: string) =>
  `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${role} ${company}`)}`;

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const FIRST = ["Ananya", "Rohan", "Meera", "Karthik", "Ishita", "Vikram", "Sneha", "Arjun", "Priya", "Nikhil", "Divya", "Siddharth", "Fatima", "Aditya", "Neha", "Rahul", "Kavya", "Imran", "Pooja", "Varun"];
const LAST = ["Iyer", "Mehta", "Nair", "Reddy", "Sharma", "Kulkarni", "Banerjee", "Menon", "Gupta", "Rao", "Shah", "Pillai", "Khan", "Joshi", "Das", "Verma", "Bhat", "Chopra", "Sen", "Patil"];

/** 4–5 stable sample people for a company, tuned to the job's skills. Clearly marked `sample: true`. */
export function sampleEmployees(company: string, jobTitle: string, skills: string[]): Employee[] {
  const h = hash(company.toLowerCase());
  const pick = (n: number) => `${FIRST[(h + n * 7) % FIRST.length]} ${LAST[(Math.floor(h / 13) + n * 11) % LAST.length]}`;
  const top = skills.slice(0, 3);
  const s1 = top[0] ?? "backend systems";
  const s2 = top[1] ?? top[0] ?? "distributed systems";
  const area = /front|ui|react/i.test(jobTitle) ? "Frontend" : /data|ml|ai/i.test(jobTitle) ? "Data" : /devops|sre|cloud|platform/i.test(jobTitle) ? "Platform" : "Backend";
  const yrs = (n: number) => 4 + ((h >> n) % 6);
  const people: Omit<Employee, "id" | "company" | "linkedin" | "sample">[] = [
    {
      name: pick(1),
      title: `Senior ${area} Engineer`,
      kind: "engineer",
      background: `${yrs(1)} yrs · ${s1}, ${s2}`,
      why: `Works with the ${s1} stack this role uses; can tell you about the team and refer you.`,
    },
    {
      name: pick(2),
      title: "Talent Acquisition Partner",
      kind: "recruiter",
      background: `Tech hiring · ${area} roles`,
      why: "Recruits for engineering roles; can confirm the opening is live and route your profile.",
    },
    {
      name: pick(3),
      title: `Engineering Manager, ${area}`,
      kind: "other",
      background: `${yrs(3) + 3} yrs · leads a ${area.toLowerCase()} team`,
      why: "Managers know which roles are really open and who is hiring for them.",
    },
    {
      name: pick(4),
      title: `Software Engineer II`,
      kind: "alumni",
      background: `${yrs(4) - 2} yrs · ${s2} · demo alumni link`,
      why: "Demo relationship: a shared college or past employer makes a warm intro easier. Confirm it before you mention it.",
    },
  ];
  if (h % 2 === 0)
    people.push({
      name: pick(5),
      title: `Staff Engineer`,
      kind: "engineer",
      background: `${yrs(5) + 5} yrs · architecture, ${s1}`,
      why: "Senior engineers' referrals tend to carry weight with hiring panels.",
    });
  const slug = company.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
  return people.map((p, i) => ({ ...p, id: `s-${slug}-${i}`, company, sample: true, linkedin: linkedinSearch(company, p.title) }));
}

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

export const hueOf = (s: string) => hash(s) % 360;
