// supabase/functions/planum-eval/index.ts
// VORÜBERGEHEND (Eval 19./20.12.2026): Vergleich der Artbestimmung (Plant.id gegen Claude Sonnet 5.5)
// und Prüfung der Agenten-Befehle. Ohne Nutzerdaten, ohne Schreibzugriff auf die Datenbank.
// Zugang nur mit Prüf-Token (hier steht nur dessen SHA-256), läuft am 22.12.2026 ab und wird nach
// der Eval gelöscht. Bilder nur von iNaturalist (freie Lizenzen), keine anderen Hosts.
import { identifyPlants } from "../_shared/plantIdentify.ts";
import { costMicros, MODEL_SONNET } from "../_shared/claude.ts";

const TOKEN_SHA256 = "c9e22fbbd67840cc677b56d92a74b9fc0a7003521e2d9696a245d2fad61a3a23";
const UNTIL = Date.parse("2026-12-22T00:00:00Z");
const HOSTS = new Set(["inaturalist-open-data.s3.amazonaws.com", "static.inaturalist.org"]);

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

function b64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function fetchImage(url: string): Promise<{ base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp"; bytes: number }> {
  const tryUrls = [url.replace("/large.", "/original."), url];
  for (const u of tryUrls) {
    const parsed = new URL(u);
    if (!HOSTS.has(parsed.hostname)) throw new Error("host not allowed");
    const res = await fetch(u);
    if (!res.ok) continue;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > 4_800_000) continue;
    const type = res.headers.get("content-type") ?? "image/jpeg";
    const mediaType = type.includes("png") ? "image/png" : type.includes("webp") ? "image/webp" : "image/jpeg";
    return { base64: b64(bytes), mediaType, bytes: bytes.length };
  }
  throw new Error("image not loadable");
}

async function plantId(base64: string) {
  const key = Deno.env.get("KINDWISE_API_KEY");
  if (!key) throw new Error("KINDWISE_API_KEY fehlt");
  const t0 = performance.now();
  const res = await fetch("https://plant.id/api/v3/identification?language=de", {
    method: "POST",
    headers: { "Api-Key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ images: [base64], classification_level: "species" }),
  });
  if (!res.ok) throw new Error(`plant.id ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const j = await res.json();
  const sug = (j?.result?.classification?.suggestions ?? []) as { name: string; probability: number }[];
  return {
    top: sug.slice(0, 3).map((s) => ({ name: s.name, p: Math.round(s.probability * 1000) / 1000 })),
    is_plant: j?.result?.is_plant?.binary ?? null,
    ms: Math.round(performance.now() - t0),
    cost_micros: 54_000,
  };
}

Deno.serve(async (req) => {
  if (Date.now() > UNTIL) return json({ error: "abgelaufen" }, 410);
  const token = req.headers.get("x-eval-token") ?? "";
  const h = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  if (h !== TOKEN_SHA256) return json({ error: "forbidden" }, 403);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  if (body.mode === "identify") {
    const url = String(body.url ?? "");
    const configs = (Array.isArray(body.configs) ? body.configs : ["sonnet:medium"]) as string[];
    let img;
    try {
      img = await fetchImage(url);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : String(e) }, 422);
    }
    const out: Record<string, unknown> = { bytes: img.bytes };
    await Promise.all(configs.map(async (c) => {
      try {
        if (c === "plantid") {
          out[c] = await plantId(img.base64);
        } else if (c.startsWith("sonnet:")) {
          const effort = c.split(":")[1] as "low" | "medium" | "high";
          const r = await identifyPlants(img, { effort });
          out[c] = {
            result: r.result, refused: r.refused, ms: r.ms, model: r.model,
            usage: r.usage, cost_micros: costMicros(MODEL_SONNET, r.usage),
          };
        }
      } catch (e) {
        out[c] = { error: e instanceof Error ? e.message : String(e) };
      }
    }));
    return json(out);
  }

  return json({ error: "unknown mode" }, 400);
});
