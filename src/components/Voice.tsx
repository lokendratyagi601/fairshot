"use client";
import { useEffect, useRef, useState } from "react";

/** Records the mic and returns an ElevenLabs transcript. */
export function MicButton({ enabled, disabled, onTranscript, onError }: { enabled: boolean; disabled?: boolean; onTranscript: (t: string) => void; onError: (m: string) => void }) {
  const [state, setState] = useState<"idle" | "rec" | "sending">("idle");
  const [secs, setSecs] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
    rec.current?.stream.getTracks().forEach((t) => t.stop());
  }, []);

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timer.current) clearInterval(timer.current);
        setState("sending");
        try {
          const fd = new FormData();
          const type = mr.mimeType || "audio/webm";
          fd.append("audio", new Blob(chunks, { type }), `voice.${type.includes("mp4") ? "mp4" : "webm"}`);
          const res = await fetch("/api/voice/stt", { method: "POST", body: fd });
          const data = await res.json();
          if (!res.ok || data.error) throw new Error(data.error ?? `HTTP ${res.status}`);
          onTranscript(data.text);
        } catch (e) {
          onError((e as Error).message);
        } finally {
          setState("idle");
        }
      };
      rec.current = mr;
      mr.start();
      setSecs(0);
      setState("rec");
      timer.current = setInterval(() => {
        setSecs((s) => {
          if (s + 1 >= 90 && mr.state === "recording") mr.stop();
          return s + 1;
        });
      }, 1000);
    } catch {
      onError("Microphone permission was denied or no mic was found.");
    }
  }

  if (!enabled) return null; // voice is optional: hidden until ELEVENLABS_API_KEY is set
  return state === "rec" ? (
    <button onClick={() => rec.current?.stop()} className="inline-flex items-center gap-2 rounded-lg bg-bad px-3 py-2 text-sm font-semibold text-black">
      <span className="h-2 w-2 animate-pulse rounded-full bg-black" /> Stop · {secs}s
    </button>
  ) : (
    <button
      onClick={start}
      disabled={disabled || state === "sending"}
      className="rounded-lg border border-good/60 bg-good/10 px-3 py-2 text-sm text-good hover:bg-good/20 disabled:opacity-50"
      title="Speak for ~30 s: experience, stack, city, expected CTC. Transcribed by ElevenLabs."
    >
      {state === "sending" ? "Transcribing…" : "🎙 Talk instead"}
    </button>
  );
}

/** Plays text through ElevenLabs TTS. */
export function ListenButton({ text, enabled }: { text: string; enabled: boolean }) {
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => audio.current?.pause(), []);
  if (!enabled) return null;
  async function play() {
    if (state === "playing") {
      audio.current?.pause();
      setState("idle");
      return;
    }
    setState("loading");
    try {
      const res = await fetch("/api/voice/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      audio.current?.pause();
      audio.current = new Audio(url);
      audio.current.onended = () => setState("idle");
      await audio.current.play();
      setState("playing");
    } catch (e) {
      console.error(e);
      setState("idle");
    }
  }
  return (
    <button onClick={play} className="rounded-full border border-line px-2.5 py-0.5 text-xs hover:border-accent" aria-label="Listen to the verdict">
      {state === "loading" ? "…" : state === "playing" ? "■ Stop" : "▶ Listen"}
    </button>
  );
}
