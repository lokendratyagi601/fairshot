"use client";
import dynamic from "next/dynamic";
import { motion } from "motion/react";
import { MessageCircle, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { Profile } from "@/lib/types";

// The chat body (markdown, streaming) loads on first open; the launcher is tiny and always ready.
const AgentChat = dynamic(() => import("./AgentChat").then((m) => m.AgentChat), {
  loading: () => <div className="m-4 skeleton h-24" />,
});

/** Floating "Ask FairShot" assistant. Stays mounted once opened, so closing it never loses the conversation. */
export function Assistant({ profile, enabled }: { profile: Profile | null; enabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);

  return (
    <>
      {opened && (
        <motion.section
          role="dialog"
          aria-label="Ask FairShot AI"
          aria-hidden={!open}
          inert={!open}
          initial={false}
          animate={open ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 16, scale: 0.96 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          style={{ transformOrigin: "bottom right", pointerEvents: open ? "auto" : "none" }}
          className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] top-3 z-40 flex flex-col overflow-hidden rounded-3xl border border-line bg-panel shadow-2xl sm:inset-x-auto sm:right-5 sm:top-auto sm:h-[min(540px,calc(100vh-8rem))] sm:w-[min(390px,calc(100vw-2.5rem))]"
        >
          <header className="flex items-center gap-3 border-b border-line px-4 py-3">
            <span className="assistant-orb grid h-9 w-9 place-items-center rounded-full text-white">
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="text-sm font-semibold">Ask FairShot</p>
              <p className="flex items-center gap-1.5 text-[11px] text-muted">
                AI Assistant
                {enabled ? (
                  <>
                    <span className="h-1.5 w-1.5 rounded-full bg-good" aria-hidden /> Online
                  </>
                ) : (
                  <span className="text-warn">· offline</span>
                )}
              </p>
            </div>
            <button onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-muted hover:bg-panel-2 hover:text-foreground" aria-label="Close assistant" title="Close">
              <X className="h-4 w-4" />
            </button>
          </header>
          <div className="min-h-0 flex-1">
            <AgentChat profile={profile} enabled={enabled} open={open} />
          </div>
        </motion.section>
      )}

      <div className="group fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-40 sm:right-5">
        <span
          role="tooltip"
          className="pointer-events-none absolute bottom-1/2 right-full mr-3 translate-y-1/2 whitespace-nowrap rounded-lg bg-foreground px-2.5 py-1 text-xs font-medium text-background opacity-0 shadow transition group-hover:opacity-100"
        >
          {open ? "Close" : "Ask FairShot AI"}
        </span>
        <button
          onClick={() => {
            setOpened(true);
            setOpen((o) => !o);
          }}
          aria-label={open ? "Close FairShot AI" : "Ask FairShot AI"}
          aria-expanded={open}
          className="assistant-orb assistant-launcher relative grid h-14 w-14 place-items-center rounded-full text-white transition duration-200 hover:scale-[1.06] active:scale-95"
        >
          {open ? (
            <X className="h-6 w-6" />
          ) : (
            <>
              <MessageCircle className="h-6 w-6" strokeWidth={2.2} />
              <Sparkles className="absolute right-3 top-3 h-3.5 w-3.5" fill="currentColor" />
            </>
          )}
        </button>
      </div>
    </>
  );
}
