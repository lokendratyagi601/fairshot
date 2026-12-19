import "server-only";
// import the library entry directly: pdf-parse's index.js runs a debug self-test when bundled
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { hasLlm, llm, MODEL } from "./llm";

export const MAX_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

export class ResumeFileError extends Error {}

function kind(file: File): "pdf" | "image" | "text" | null {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (IMAGE_TYPES.includes(file.type) || /\.(jpe?g|png|webp)$/.test(name)) return "image";
  if (file.type.startsWith("text/") || /\.(txt|md)$/.test(name)) return "text";
  return null;
}

/** Turns an uploaded résumé (PDF, JPG/PNG/WebP or text) into plain text. Nothing is written to disk. */
export async function resumeFileToText(file: File): Promise<{ text: string; source: "pdf" | "image" | "text" }> {
  if (file.size === 0) throw new ResumeFileError("The file is empty.");
  if (file.size > MAX_BYTES) throw new ResumeFileError("File is larger than 8 MB.");
  const k = kind(file);
  if (!k) throw new ResumeFileError("Unsupported file. Upload a PDF, JPG, PNG or WebP.");
  const bytes = new Uint8Array(await file.arrayBuffer());

  if (k === "text") return { text: new TextDecoder().decode(bytes), source: "text" };

  if (k === "pdf") {
    let text = "";
    try {
      const res = await pdfParse(Buffer.from(bytes));
      text = (res.text ?? "").trim();
    } catch (e) {
      console.error("[resumeFile] PDF parse failed:", e);
      throw new ResumeFileError("Couldn't read that PDF. Is it password-protected or corrupted?");
    }
    if (text.replace(/\s/g, "").length < 40)
      throw new ResumeFileError("This PDF has no selectable text (it's probably a scan). Upload it as a JPG or PNG instead.");
    return { text, source: "pdf" };
  }

  // image → transcribe with the vision-capable model behind Divyam
  if (!hasLlm()) throw new ResumeFileError("Reading images needs DIVYAM_API_KEY. Upload a PDF or paste the text instead.");
  const mime = file.type && file.type !== "image/jpg" ? file.type : "image/jpeg";
  const b64 = Buffer.from(bytes).toString("base64");
  const res = await llm().chat.completions.create({
    model: MODEL,
    max_tokens: 4000,
    temperature: 0,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Transcribe this résumé image to plain text, faithfully and completely. Keep the structure (sections, bullets). Output only the transcription. If the image is not a résumé or CV, reply exactly: NOT_A_RESUME",
          },
          { type: "image_url", image_url: { url: `data:${mime};base64,${b64}` } },
        ],
      },
    ],
  });
  const text = (res.choices[0]?.message?.content ?? "").trim();
  if (!text || text.includes("NOT_A_RESUME")) throw new ResumeFileError("That image doesn't look like a résumé.");
  return { text, source: "image" };
}
