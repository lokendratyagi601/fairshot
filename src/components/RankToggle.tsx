"use client";
import { Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const OPTIONS = {
  fit: {
    label: "Skills match",
    sub: "Jobs that best align with your skills and experience.",
    tip: "Ranks jobs by how closely their required skills, experience, location and pay match your résumé.",
  },
  odds: {
    label: "Shortlist potential",
    sub: "Jobs where your profile may have stronger shortlisting potential.",
    tip: "An estimate, not a prediction: combines your skills match, where you'd rank among the job's real applicants, and how often the company moves applicants forward.",
  },
} as const;

/** Two clearly-named ranking modes, each with a one-line subtitle and an ⓘ tooltip that also works on tap. */
export function RankToggle({ value, onChange }: { value: "fit" | "odds"; onChange: (v: "fit" | "odds") => void }) {
  const [tip, setTip] = useState<"fit" | "odds" | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!tip) return;
    const close = (e: Event) => ref.current && !ref.current.contains(e.target as Node) && setTip(null);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setTip(null);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [tip]);

  return (
    <div ref={ref} className="relative grid grid-cols-2 gap-1 rounded-2xl border border-line bg-panel p-1" role="radiogroup" aria-label="Rank jobs by">
      {(Object.keys(OPTIONS) as ("fit" | "odds")[]).map((k) => {
        const o = OPTIONS[k];
        const active = value === k;
        return (
          <div key={k} className="relative">
            <button
              role="radio"
              aria-checked={active}
              onClick={() => onChange(k)}
              className={`w-full rounded-xl px-2.5 py-2 pr-7 text-left transition ${active ? "bg-accent text-on-accent shadow-sm" : "hover:bg-panel-2"}`}
            >
              <span className="block text-xs font-semibold">{o.label}</span>
              <span className={`mt-0.5 block text-[10.5px] leading-snug ${active ? "text-on-accent/85" : "text-muted"}`}>{o.sub}</span>
            </button>
            <button
              type="button"
              onClick={() => setTip((t) => (t === k ? null : k))}
              onMouseEnter={() => setTip(k)}
              onMouseLeave={() => setTip((t) => (t === k ? null : t))}
              aria-label={`What is ${o.label}?`}
              aria-expanded={tip === k}
              className={`absolute right-1.5 top-1.5 rounded-full p-0.5 ${active ? "text-on-accent/80 hover:text-on-accent" : "text-muted hover:text-foreground"}`}
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
      {tip && (
        <p role="tooltip" className="absolute left-0 right-0 top-full z-30 mt-1.5 rounded-xl border border-line bg-panel p-2.5 text-xs leading-relaxed shadow-xl">
          <b>{OPTIONS[tip].label}:</b> {OPTIONS[tip].tip}
        </p>
      )}
    </div>
  );
}
