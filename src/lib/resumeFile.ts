import "server-only";
// import the library entry directly: pdf-parse's index.js runs a debug self-test when bundled
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { hasLlm, llm, MODEL } from "./llm";

export const MAX_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

export class ResumeFileError extends Error {}

/** Decide by the file's real bytes first (a renamed JPG is still a JPG), then by MIME type / extension. */
function sniff(b: Uint8Array): "pdf" | "image" | null {
  const head = String.fromCharCode(...b.subarray(0, 1024));
  if (head.includes("%PDF-")) return "pdf";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image"; // JPEG
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image"; // PNG
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return "image";
  if (b[0] === 0x50 && b[1] === 0x4b) return null; // ZIP container: .docx / .pages
  return null;
}

function imageMime(b: Uint8Array): string {
  if (b[0] === 0x89) return "image/png";
  if (b[0] === 0x52) return "image/webp";
  return "image/jpeg";
}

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
  const bytes = new Uint8Array(await file.arrayBuffer());
  const claimed = kind(file);
  const real = sniff(bytes);
  if (bytes[0] === 0x50 && bytes[1] === 0x4b)
    throw new ResumeFileError("Word / ZIP files aren't supported yet. Save it as PDF (File → Save as → PDF) and upload that.");
  const k = real ?? (claimed === "text" ? "text" : null);
  if (!k)
    throw new ResumeFileError(
      claimed === "pdf"
        ? "That file isn't a valid PDF (it may be corrupted or only renamed to .pdf)."
        : "Unsupported file. Upload a PDF, JPG, PNG or WebP.",
    );

  if (k === "text") return { text: new TextDecoder().decode(bytes), source: "text" };

  if (k === "pdf") {
    let text = "";
    try {
      const res = await pdfParse(Buffer.from(bytes));
      text = (res.text ?? "").trim();
    } catch (e) {
      const name = (e as { name?: string })?.name ?? "";
      console.error("[resumeFile] PDF parse failed:", name, (e as Error)?.message);
      if (name === "PasswordException" || /password/i.test((e as Error)?.message ?? ""))
        throw new ResumeFileError("This PDF is password-protected. Remove the password (or print it to a new PDF) and upload again.");
      throw new ResumeFileError("Couldn't read that PDF: the file looks damaged. Re-export it from your editor and try again.");
    }
    if (text.replace(/\s/g, "").length < 40)
      throw new ResumeFileError("This PDF has no selectable text (it's probably a scan). Upload it as a JPG or PNG instead.");
    return { text, source: "pdf" };
  }

  // image → transcribe with the vision-capable model behind Divyam
  if (!hasLlm()) throw new ResumeFileError("Reading images needs DIVYAM_API_KEY. Upload a PDF or paste the text instead.");
  const mime = imageMime(bytes);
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
