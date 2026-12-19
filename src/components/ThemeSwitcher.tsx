"use client";
import { AnimatePresence, motion } from "motion/react";
import { Check, Moon, Sparkles, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export type ThemeName = "light" | "dark" | "aurora";
export const THEMES: { key: ThemeName; label: string; icon: typeof Sun; preview: { bg: string; card: string; accent: string; text: string } }[] = [
  { key: "light", label: "Light", icon: Sun, preview: { bg: "#f6f7fb", card: "#ffffff", accent: "#4f6bff", text: "#0f172a" } },
  { key: "dark", label: "Dark", icon: Moon, preview: { bg: "#0b0d12", card: "#181c25", accent: "#7c9cff", text: "#e7e9ee" } },
  {
    key: "aurora",
    label: "Aurora",
    icon: Sparkles,
    preview: { bg: "linear-gradient(135deg,#3b2a8c,#1e3a8a 55%,#5b2160)", card: "rgba(255,255,255,.16)", accent: "#a78bfa", text: "#efeaff" },
  },
];

export function applyTheme(t: ThemeName) {
  document.documentElement.setAttribute("data-theme", t);
  try {
    localStorage.setItem("fairshot-theme", t);
  } catch {}
}

export function currentTheme(): ThemeName {
  if (typeof document === "undefined") return "light";
  return (document.documentElement.dataset.theme as ThemeName) || "light";
}

export function ThemeSwitcher() {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeName>("light");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // sync with what the pre-paint script applied (localStorage or system preference)
    setTheme(currentTheme()); // eslint-disable-line react-hooks/set-state-in-effect
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, []);

  function choose(t: ThemeName) {
    applyTheme(t);
    setTheme(t);
    setOpen(false);
  }

  const Active = THEMES.find((t) => t.key === theme)?.icon ?? Sun;
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Change theme"
        className="grid h-8 w-8 place-items-center rounded-full border border-line bg-panel text-foreground transition hover:border-accent"
      >
        <Active className="h-4 w-4" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 z-50 mt-2 w-[300px] rounded-2xl border border-line bg-panel p-3"
          >
            <p className="mb-2 px-1 text-xs font-medium uppercase tracking-wider text-muted">Theme</p>
            <div className="grid grid-cols-3 gap-2">
              {THEMES.map((t) => (
                <button
                  key={t.key}
                  role="menuitemradio"
                  aria-checked={theme === t.key}
                  onClick={() => choose(t.key)}
                  className={`group rounded-xl border p-1.5 text-left transition ${theme === t.key ? "border-accent ring-2 ring-accent/30" : "border-line hover:border-accent/60"}`}
                >
                  <div className="relative h-14 overflow-hidden rounded-lg" style={{ background: t.preview.bg }}>
                    <div className="absolute left-1.5 top-1.5 h-2 w-8 rounded-full" style={{ background: t.preview.text, opacity: 0.8 }} />
                    <div className="absolute bottom-1.5 left-1.5 right-1.5 h-6 rounded-md p-1" style={{ background: t.preview.card }}>
                      <div className="h-1.5 w-3/4 rounded-full" style={{ background: t.preview.accent }} />
                      <div className="mt-1 h-1 w-1/2 rounded-full" style={{ background: t.preview.text, opacity: 0.35 }} />
                    </div>
                    {theme === t.key && (
                      <span className="absolute right-1 top-1 grid h-4 w-4 place-items-center rounded-full bg-accent text-on-accent">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                  <span className="mt-1 flex items-center gap-1 px-0.5 text-xs">
                    <t.icon className="h-3 w-3" /> {t.label}
                  </span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
