// scripts/eval-plant-id.ts
// Eval Artbestimmung: Plant.id (Kindwise) vs. Claude Haiku 5.5 vs. Claude Sonnet 5.5.
// Misst mit genau dem Produktions-Prompt aus supabase/functions/_shared/speciesScan.ts.
//
// Vorbereitung:
//   1. 30 eigene Fotos bekannter Arten in einen Ordner legen (Pflanzenfotos, keine Etiketten;
//      gemischt: Zimmerpflanzen, Kräuter, Obst/Gemüse im Topf; verschiedene Licht-/Winkel).
//   2. Daneben truth.csv:   datei;wissenschaftlicher_name
//                           monstera1.jpg;Monstera deliciosa
//   3. Schlüssel nur als Umgebungsvariablen (nie ins Repo):
//        ANTHROPIC_API_KEY   (oder vorher: ant auth login)
//        KINDWISE_API_KEY    (Plant.id; ohne Key wird Plant.id übersprungen)
//
// Aufruf (kostet echtes Geld: ca. 30 × (0,05 € Plant.id + 0,0004 $ Haiku + 0,008 $ Sonnet) ≈ 1,75 €):
//   deno run --allow-read --allow-write=scripts/output --allow-net --allow-env \
//     scripts/eval-plant-id.ts ./eval-fotos [--no-sonnet]
//
// Entscheidungsregel (CLAUDE.md): Claude Top-1 ≥ Plant.id − 5 Prozentpunkte → Plant.id fliegt raus.
// Sonst Plant.id nur als Fallback bei Claude-Konfidenz < 0,6.
import { join } from "jsr:@std/path@1";
import { costMicros, MODEL_HAIKU, MODEL_SONNET, sniffImage } from "../supabase/functions/_shared/claude.ts";
import { scanImage } from "../supabase/functions/_shared/speciesScan.ts";

const dir = Deno.args.find((a) => !a.startsWith("--"));
if (!dir) {
  console.error("Ordner mit Fotos + truth.csv angeben");
  Deno.exit(1);
}
const withSonnet = !Deno.args.includes("--no-sonnet");
const plantIdKey = Deno.env.get("KINDWISE_API_KEY");
const PLANTID_EUR = 0.05;

const norm = (s: string | null | undefined) =>
  (s ?? "").toLowerCase().replace(/['"„“]/g, "").replace(/\s+(var\.|subsp\.|cv\.).*$/, "")
    .split(/\s+/).slice(0, 2).join(" ").trim();
const genus = (s: string) => norm(s).split(" ")[0];

type Row = { file: string; truth: string };
const rows: Row[] = (await Deno.readTextFile(join(dir, "truth.csv")))
  .split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("datei"))
  .map((l) => {
    const [file, truth] = l.split(/[;,]/).map((x) => x.trim());
    return { file, truth };
  });

async function plantId(b64: string): Promise<{ names: string[]; p: number; ms: number }> {
  const t = performance.now();
  const res = await fetch("https://plant.id/api/v3/identification?language=de", {
    method: "POST",
    headers: { "Api-Key": plantIdKey!, "Content-Type": "application/json" },
    body: JSON.stringify({ images: [b64], classification_level: "species", similar_images: false }),
  });
  if (!res.ok) throw new Error(`Plant.id ${res.status}`);
  const j = await res.json();
  const sug = (j?.result?.classification?.suggestions ?? []) as { name: string; probability: number }[];
  return { names: sug.slice(0, 3).map((s) => s.name), p: sug[0]?.probability ?? 0, ms: performance.now() - t };
}

async function claudeId(b64: string, mediaType: "image/jpeg" | "image/png" | "image/webp", model: string) {
  const t = performance.now();
  const r = await scanImage({ base64: b64, mediaType }, model);
  const names = r.scan ? [r.scan.scientific_name ?? "", ...r.scan.alternatives.map((a) => a.scientific_name)] : [];
  return { names: names.filter(Boolean).slice(0, 3), p: r.scan?.confidence ?? 0, ms: performance.now() - t, micros: costMicros(r.model, r.usage) };
}

type Res = { names: string[]; p: number; ms: number; micros?: number; error?: string };
type Line = { file: string; truth: string; results: Record<string, Res> };
const engines = ["claude-haiku", ...(withSonnet ? ["claude-sonnet"] : []), ...(plantIdKey ? ["plantid"] : [])];
const out: Line[] = [];

for (const row of rows) {
  const bytes = await Deno.readFile(join(dir, row.file));
  const mediaType = sniffImage(bytes);
  if (!mediaType) {
    console.warn(`übersprungen (kein JPEG/PNG/WebP): ${row.file}`);
    continue;
  }
  if (bytes.length > 5 * 1024 * 1024) {
    console.warn(`übersprungen (> 5 MB, bitte verkleinern): ${row.file}`);
    continue;
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const b64 = btoa(bin);
  const line: Line = { file: row.file, truth: row.truth, results: {} };
  for (const e of engines) {
    try {
      line.results[e] = e === "plantid"
        ? await plantId(b64)
        : await claudeId(b64, mediaType, e === "claude-haiku" ? MODEL_HAIKU : MODEL_SONNET);
    } catch (err) {
      line.results[e] = { names: [], p: 0, ms: 0, error: err instanceof Error ? err.message : String(err) };
    }
  }
  out.push(line);
  console.log(row.file, engines.map((e) => `${e}: ${line.results[e].names[0] ?? "–"}`).join(" | "));
}

const summary: Record<string, Record<string, number>> = {};
for (const e of engines) {
  const n = out.length;
  const top1 = out.filter((l) => norm(l.results[e].names[0]) === norm(l.truth)).length;
  const top3 = out.filter((l) => l.results[e].names.some((x) => norm(x) === norm(l.truth))).length;
  const gen = out.filter((l) => l.results[e].names[0] && genus(l.results[e].names[0]) === genus(l.truth)).length;
  const conf = out.filter((l) => l.results[e].p >= 0.6);
  const confOk = conf.filter((l) => norm(l.results[e].names[0]) === norm(l.truth)).length;
  const ms = out.reduce((s, l) => s + l.results[e].ms, 0) / Math.max(1, n);
  const costUsd = e === "plantid" ? NaN : out.reduce((s, l) => s + (l.results[e].micros ?? 0), 0) / 1e6;
  summary[e] = {
    n, top1: top1 / n, top3: top3 / n, genus: gen / n,
    precision_at_0_6: conf.length ? confOk / conf.length : 0, coverage_at_0_6: conf.length / n,
    avg_ms: Math.round(ms), cost_usd_total: costUsd, errors: out.filter((l) => l.results[e].error).length,
  };
}

console.log("\nErgebnis");
console.table(summary);
if (summary["plantid"]) {
  const pid = summary["plantid"].top1;
  const best = Math.max(summary["claude-haiku"].top1, summary["claude-sonnet"]?.top1 ?? 0);
  const diff = (best - pid) * 100;
  console.log(`Plant.id Top-1 ${(pid * 100).toFixed(1)} % · bestes Claude ${(best * 100).toFixed(1)} % · Δ ${diff.toFixed(1)} pp`);
  console.log(
    diff >= -5
      ? "→ Entscheid: Plant.id raus, Artbestimmung nur über Claude (species-scan)."
      : "→ Entscheid: Claude zuerst, Plant.id nur als Fallback bei Claude-Konfidenz < 0,6.",
  );
  console.log(`Plant.id-Kosten dieser Eval: ${(out.length * PLANTID_EUR).toFixed(2)} €`);
}
await Deno.mkdir("scripts/output", { recursive: true });
const file = `scripts/output/eval-plant-id-${new Date().toISOString().slice(0, 10)}.json`;
await Deno.writeTextFile(file, JSON.stringify({ summary, lines: out }, null, 2));
console.log(`Details: ${file}`);
