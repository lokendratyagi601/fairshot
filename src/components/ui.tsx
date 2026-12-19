"use client";
import type { ReactNode } from "react";

export function Card({ title, sub, children, className = "" }: { title?: ReactNode; sub?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-panel/90 p-4 rise ${className}`}>
      {title && (
        <header className="mb-3">
          <h3 className="text-sm font-semibold tracking-wide text-foreground">{title}</h3>
          {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
        </header>
      )}
      {children}
    </section>
  );
}

export function scoreColor(s: number) {
  return s >= 75 ? "var(--good)" : s >= 55 ? "var(--warn)" : "var(--bad)";
}

export function Ring({ value, size = 56, stroke = 6, label }: { value: number; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} aria-label={`${label ?? "score"} ${v} out of 100`} role="img">
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={scoreColor(v)}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v / 100)}
          style={{ transition: "stroke-dashoffset .6s ease" }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-sm font-semibold tabular-nums">{v}</span>
    </div>
  );
}

export function Bar({ value, color = "var(--accent)", h = 6 }: { value: number; color?: string; h?: number }) {
  return (
    <div className="w-full overflow-hidden rounded-full bg-panel-2" style={{ height: h }}>
      <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color, transition: "width .6s ease" }} />
    </div>
  );
}

export function Chip({ children, tone = "neutral", onRemove }: { children: ReactNode; tone?: "neutral" | "good" | "bad" | "accent"; onRemove?: () => void }) {
  const tones = {
    neutral: "border-line bg-panel-2 text-foreground/90",
    good: "border-good/40 bg-good/10 text-good",
    bad: "border-bad/40 bg-bad/10 text-bad",
    accent: "border-accent/40 bg-accent/10 text-accent",
  } as const;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${tones[tone]}`}>
      {children}
      {onRemove && (
        <button onClick={onRemove} className="ml-0.5 opacity-60 hover:opacity-100" aria-label="remove">
          ×
        </button>
      )}
    </span>
  );
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;
export const lpa = (x: number | null | undefined) => (x == null ? "—" : `₹${x % 1 ? x.toFixed(1) : x} L`);
