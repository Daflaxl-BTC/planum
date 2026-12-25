// supabase/functions/_shared/claude.ts
// Claude-API-Zugriff für alle KI-Funktionen. Schlüssel nur als Edge-Secret
// ANTHROPIC_API_KEY, nie im Client. Modellrouting laut CLAUDE.md:
//   Haiku 5.5  – Chat, Etikett/Art, Herkunft, Briefing, Wachstum (billig, schnell)
//   Sonnet 5.5 – Foto-Diagnose, nur auf Knopfdruck
import Anthropic from "npm:@anthropic-ai/sdk@1.20.0";

export const MODEL_HAIKU = "claude-haiku-5-5";
export const MODEL_SONNET = "claude-sonnet-5-5";

// Preise in USD je Million Tokens = Mikro-Dollar je Token.
// Haiku: Prompts bis 100K Tokens (wir bleiben weit darunter).
const PRICES: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  "claude-haiku-5-5": { input: 0.10, output: 0.50, cacheRead: 0.01, cacheWrite: 0.125 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.10, cacheWrite: 2.5 },
  // Server-Fallback bei Ablehnung kann auf andere Modelle routen; Sonnet-Preis als Näherung.
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.20, cacheWrite: 2.5 },
};

export type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

export function costMicros(model: string, usage: Usage): number {
  const p = PRICES[model] ?? PRICES[MODEL_SONNET];
  const micros = usage.input_tokens * p.input +
    usage.output_tokens * p.output +
    (usage.cache_read_input_tokens ?? 0) * p.cacheRead +
    (usage.cache_creation_input_tokens ?? 0) * p.cacheWrite;
  return Math.round(micros);
}

let client: Anthropic | null = null;
export function claude(): Anthropic {
  if (client) return client;
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY fehlt");
  // ANTHROPIC_BASE_URL nur für die Tests (tests/functions/anthropic-mock.mjs); in Produktion nicht gesetzt.
  const baseURL = Deno.env.get("ANTHROPIC_BASE_URL") || undefined;
  client = new Anthropic({ apiKey, baseURL, maxRetries: 2 });
  return client;
}

export class AiRefusal extends Error {
  constructor(public category: string | null) {
    super("refusal");
  }
}

type AnyBlock = { type: string; text?: string };
export function textOf(content: AnyBlock[]): string {
  return content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("").trim();
}

// Prüft stop_reason vor dem Lesen des Inhalts.
export function assertUsable(msg: { stop_reason: string | null; stop_details?: { category?: string | null } | null }) {
  if (msg.stop_reason === "refusal") throw new AiRefusal(msg.stop_details?.category ?? null);
}

export function parseJsonText<T>(content: AnyBlock[]): T {
  const raw = textOf(content);
  return JSON.parse(raw) as T;
}

// ---------------------------------------------------------------------------
// Bilder: Typ per Magic Bytes prüfen, Größe begrenzen
// ---------------------------------------------------------------------------

export type ImageMediaType = "image/jpeg" | "image/png" | "image/webp";
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // API-Grenze je Bild

export function decodeBase64(b64: string): Uint8Array {
  const clean = b64.replace(/^data:[^,]+,/, "");
  return Uint8Array.from(atob(clean), (c) => c.charCodeAt(0));
}

export function sniffImage(bytes: Uint8Array): ImageMediaType | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return "image/webp";
  return null;
}

export type CheckedImage = { bytes: Uint8Array; base64: string; mediaType: ImageMediaType };

export function checkImage(b64: unknown): CheckedImage | { error: string } {
  if (typeof b64 !== "string" || b64.length < 100) return { error: "image_base64 required" };
  let bytes: Uint8Array;
  try {
    bytes = decodeBase64(b64);
  } catch {
    return { error: "invalid base64" };
  }
  if (bytes.length > MAX_IMAGE_BYTES) return { error: "image too large (max 5 MB)" };
  const mediaType = sniffImage(bytes);
  if (!mediaType) return { error: "unsupported image type (jpeg, png, webp)" };
  return { bytes, base64: b64.replace(/^data:[^,]+,/, ""), mediaType };
}

export function imageBlock(img: CheckedImage) {
  return {
    type: "image" as const,
    source: { type: "base64" as const, media_type: img.mediaType, data: img.base64 },
  };
}

export function urlImageBlock(url: string) {
  return { type: "image" as const, source: { type: "url" as const, url } };
}

// GTIN-8/12/13/14 Prüfziffer
export function isValidGtin(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

export function clamp(n: unknown, min: number, max: number, fallback: number): number {
  const v = typeof n === "number" && Number.isFinite(n) ? n : fallback;
  return Math.min(max, Math.max(min, v));
}

export function todayBerlin(now = new Date()): string {
  return now.toLocaleDateString("de-DE", {
    timeZone: "Europe/Berlin", weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
}
