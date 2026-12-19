import "server-only";

const BASE = "https://api.elevenlabs.io/v1";
export const hasVoice = () => !!process.env.ELEVENLABS_API_KEY;

function key() {
  const k = process.env.ELEVENLABS_API_KEY;
  if (!k) throw new Error("ELEVENLABS_API_KEY is not set in .env.local");
  return k;
}

/** Speech → text with ElevenLabs Scribe. */
export async function transcribe(audio: Blob, filename = "voice.webm"): Promise<string> {
  const fd = new FormData();
  fd.append("model_id", process.env.ELEVENLABS_STT_MODEL || "scribe_v1");
  fd.append("file", audio, filename);
  const res = await fetch(`${BASE}/speech-to-text`, { method: "POST", headers: { "xi-api-key": key() }, body: fd });
  if (!res.ok) throw new Error(`ElevenLabs STT ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { text?: string };
  return (data.text ?? "").trim();
}

/** Text → speech (MP3 stream) with ElevenLabs. */
export async function speak(text: string): Promise<Response> {
  const voice = process.env.ELEVENLABS_VOICE_ID || "JBFqnCBsd6RMkjVDRZzb"; // "George" premade voice
  const res = await fetch(`${BASE}/text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key(), "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({ text: text.slice(0, 2500), model_id: process.env.ELEVENLABS_TTS_MODEL || "eleven_flash_v2_5" }),
  });
  if (!res.ok) throw new Error(`ElevenLabs TTS ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}
