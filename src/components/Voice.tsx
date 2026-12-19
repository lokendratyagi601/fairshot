"use client";
import { useEffect, useRef, useState } from "react";

/* ------------------------------------------------------------------ *
 * Dictation: live words while you speak + an accurate final transcript.
 *
 *  idle ──start──▶ recording ──stop──▶ finalizing ──▶ idle (text appended)
 *                     │                    │
 *                     └──── error ◀────────┘
 *
 *  • Live preview: the browser's SpeechRecognition (interim + final results), when available.
 *  • Final text:   the recorded audio is transcribed by ElevenLabs Scribe; it replaces the live
 *                  draft of *that recording only*. If Scribe fails, the live draft is kept.
 *  • Stopping never submits anything: the caller decides what to do with the text.
 * ------------------------------------------------------------------ */

export type DictationState = "idle" | "recording" | "finalizing" | "error";

type SR = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function speechRecognitionCtor(): (new () => SR) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Appends a new recording to existing text as its own paragraph — never replaces what's there. */
export function appendParagraph(existing: string, addition: string): string {
  const a = existing.replace(/\s+$/, "");
  const b = addition.trim();
  if (!b) return existing;
  if (!a) return b;
  return `${a}\n\n${b}`;
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

export function useDictation({
  onFinal,
  onError,
  maxSec = 180,
  lang = "en-IN",
}: {
  /** Called once per recording with the finalised text (already trimmed) and its duration. */
  onFinal: (text: string, durationSec: number) => void;
  onError: (message: string) => void;
  maxSec?: number;
  lang?: string;
}) {
  const [state, setState] = useState<DictationState>("idle");
  const [secs, setSecs] = useState(0);
  const [live, setLive] = useState(""); // current recording only: finals + interim
  const [levels, setLevels] = useState<number[]>(() => Array(24).fill(0));
  const [liveSupported, setLiveSupported] = useState(true);

  const media = useRef<{ mr: MediaRecorder; stream: MediaStream; ctx: AudioContext | null } | null>(null);
  const sr = useRef<SR | null>(null);
  const srFinal = useRef(""); // confirmed words from SpeechRecognition for this recording
  const srInterim = useRef("");
  const wantSr = useRef(false);
  const raf = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);
  const cbs = useRef({ onFinal, onError });
  useEffect(() => {
    cbs.current = { onFinal, onError };
  });

  const cleanup = () => {
    wantSr.current = false;
    cancelAnimationFrame(raf.current);
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    try {
      sr.current?.abort();
    } catch {}
    sr.current = null;
    media.current?.stream.getTracks().forEach((t) => t.stop());
    media.current?.ctx?.close().catch(() => {});
  };
  useEffect(() => () => cleanup(), []);

  function startSpeechRecognition() {
    const Ctor = speechRecognitionCtor();
    if (!Ctor) {
      setLiveSupported(false);
      return;
    }
    const r = new Ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) srFinal.current = tidy(`${srFinal.current} ${res[0].transcript}`);
        else interim += res[0].transcript;
      }
      srInterim.current = tidy(interim);
      setLive(tidy(`${srFinal.current} ${srInterim.current}`));
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "language-not-supported") {
        wantSr.current = false;
        setLiveSupported(false);
      }
    };
    // Chrome ends recognition after a pause; keep it going for as long as we're recording.
    r.onend = () => {
      if (srInterim.current) srFinal.current = tidy(`${srFinal.current} ${srInterim.current}`);
      srInterim.current = "";
      if (wantSr.current) {
        try {
          r.start();
        } catch {}
      }
    };
    sr.current = r;
    wantSr.current = true;
    try {
      r.start();
    } catch {
      setLiveSupported(false);
    }
  }

  function startMeter(stream: MediaStream): AudioContext | null {
    try {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      let last = 0;
      const tick = (t: number) => {
        raf.current = requestAnimationFrame(tick);
        if (t - last < 70) return;
        last = t;
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        const rms = Math.min(1, Math.sqrt(sum / buf.length) * 4);
        setLevels((l) => [...l.slice(1), rms]);
      };
      raf.current = requestAnimationFrame(tick);
      return ctx;
    } catch {
      return null;
    }
  }

  async function start() {
    if (state === "recording" || state === "finalizing") return;
    srFinal.current = "";
    srInterim.current = "";
    setLive("");
    setLevels(Array(24).fill(0));
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setState("error");
      cbs.current.onError("Microphone permission was denied or no mic was found. You can type your answer instead.");
      return;
    }
    const mr = new MediaRecorder(stream);
    const chunks: BlobPart[] = [];
    mr.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    mr.onstop = () => void finalize(new Blob(chunks, { type: mr.mimeType || "audio/webm" }));
    media.current = { mr, stream, ctx: startMeter(stream) };
    startSpeechRecognition();
    startedAt.current = Date.now();
    mr.start(1000);
    setSecs(0);
    setState("recording");
    timer.current = setInterval(() => {
      const s = Math.floor((Date.now() - startedAt.current) / 1000);
      setSecs(s);
      if (s >= maxSec) stop();
    }, 250);
  }

  /** Stops the microphone only. The finalised text is delivered through onFinal; nothing is submitted. */
  function stop() {
    const m = media.current;
    if (!m || m.mr.state !== "recording") return;
    setState("finalizing");
    wantSr.current = false;
    try {
      sr.current?.stop(); // flushes pending interim results as final
    } catch {}
    cancelAnimationFrame(raf.current);
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    m.mr.stop();
  }

  async function finalize(blob: Blob) {
    const duration = (Date.now() - startedAt.current) / 1000;
    media.current?.stream.getTracks().forEach((t) => t.stop());
    media.current?.ctx?.close().catch(() => {});
    media.current = null;
    await new Promise((r) => setTimeout(r, 350)); // let SpeechRecognition deliver its last final result
    const draft = tidy(`${srFinal.current} ${srInterim.current}`);
    let text = draft;
    let problem: string | null = null;
    if (blob.size > 0) {
      try {
        const fd = new FormData();
        fd.append("audio", blob, `voice.${blob.type.includes("mp4") ? "mp4" : "webm"}`);
        const res = await fetch("/api/voice/stt", { method: "POST", body: fd });
        const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        if (!res.ok || data.error) throw new Error(data.error ?? `HTTP ${res.status}`);
        if (tidy(data.text ?? "")) text = tidy(data.text);
      } catch (e) {
        problem = draft
          ? null // live draft is good enough; keep it silently
          : `Couldn't transcribe that recording (${(e as Error).message}). Try again or type your answer.`;
      }
    }
    try {
      sr.current?.abort();
    } catch {}
    sr.current = null;
    setLive("");
    if (text) {
      cbs.current.onFinal(text, duration);
      setState("idle");
    } else {
      setState(problem ? "error" : "idle");
      cbs.current.onError(problem ?? "I didn't catch any words. Move closer to the mic and try again.");
    }
  }

  return { state, secs, live, levels, liveSupported, start, stop };
}

/** Bars driven by the real microphone level. */
export function LiveWaveform({ levels, color = "var(--bad)" }: { levels: number[]; color?: string }) {
  return (
    <div className="flex h-7 items-center gap-[3px]" role="img" aria-label="Microphone level">
      {levels.map((v, i) => (
        <span
          key={i}
          className="w-[3px] rounded-full transition-[height] duration-75"
          style={{ height: `${Math.max(3, Math.round(v * 28))}px`, background: color, opacity: 0.45 + v * 0.55 }}
        />
      ))}
    </div>
  );
}

/** Landing-page dictation: appends what you say to the résumé box; never submits on its own. */
export function MicButton({
  enabled,
  disabled,
  onTranscript,
  onLive,
  onError,
}: {
  enabled: boolean;
  disabled?: boolean;
  onTranscript: (t: string) => void;
  onLive?: (t: string | null) => void;
  onError: (m: string) => void;
}) {
  const d = useDictation({ onFinal: (t) => onTranscript(t), onError, maxSec: 120 });
  const onLiveRef = useRef(onLive);
  useEffect(() => {
    onLiveRef.current = onLive;
  });
  useEffect(() => {
    onLiveRef.current?.(d.state === "recording" || d.state === "finalizing" ? d.live : null);
  }, [d.live, d.state]);
  if (!enabled) return null; // voice is optional: hidden until ELEVENLABS_API_KEY is set
  if (d.state === "recording")
    return (
      <button onClick={d.stop} className="inline-flex items-center gap-2 rounded-lg bg-bad px-3 py-2 text-sm font-semibold text-on-accent" aria-label="Stop recording">
        <span className="h-2 w-2 animate-pulse rounded-full bg-on-accent" /> Stop · {d.secs}s
        <LiveWaveform levels={d.levels.slice(-10)} color="var(--on-accent)" />
      </button>
    );
  return (
    <button
      onClick={d.start}
      disabled={disabled || d.state === "finalizing"}
      className="rounded-lg border border-good/60 bg-good/10 px-3 py-2 text-sm text-good hover:bg-good/20 disabled:opacity-50"
      title="Speak about your experience, stack, city and expected CTC. Words appear live; ElevenLabs polishes the transcript."
    >
      {d.state === "finalizing" ? "Finishing transcript…" : "🎙 Talk instead"}
    </button>
  );
}

/** Fetches ElevenLabs speech for `text` and plays it. Resolves with the audio element once playback starts. */
export async function playTts(text: string): Promise<HTMLAudioElement> {
  const res = await fetch("/api/voice/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`);
  const audio = new Audio(URL.createObjectURL(await res.blob()));
  await audio.play();
  return audio;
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
