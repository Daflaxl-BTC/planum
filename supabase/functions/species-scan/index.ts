// supabase/functions/species-scan/index.ts
// Herkunftskarte, Schritt 1: Etikett, EAN oder Pflanzenfoto → Art → Artenprofil.
//   1. EAN bekannt (ean_species)          → Art aus Cache, kein KI-Call
//   2. sonst Haiku Vision liest Etikett/EAN bzw. bestimmt die Pflanze (Structured Output)
//   3. Art in plant_species anlegen/finden, EAN cachen
//   4. Artenprofil (Herkunft, Klima, Gießfaktoren) je Art einmal erzeugen
// Mit nur { species_id } wird lediglich das Profil erzeugt/geliefert.
// Kontingent: Topf "identify" (Missbrauchsschutz; Artbestimmung zählt nicht ins Produktkontingent).
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { finish, release, reserve } from "../_shared/aiQuota.ts";
import { AiRefusal, checkImage, clamp, isValidGtin, MODEL_HAIKU } from "../_shared/claude.ts";
import { type Scan, scanImage } from "../_shared/speciesScan.ts";
import { type Ctx, isUuid, json, preflight, readJson, requireUser } from "../_shared/http.ts";
import { generateSpeciesProfile, sanitizeProfile, saveSpeciesProfile } from "../_shared/speciesProfile.ts";

const SPECIES_OUT =
  "id, scientific_name, common_name_de, native_regions, origin_summary, climate, care_profile, " +
  "light_requirement, ai_confidence, ai_generated_at";

const cleanName = (s: string) =>
  s.replace(/[^A-Za-zÀ-ÿ×\-\s.']/g, "").replace(/\s+/g, " ").trim().slice(0, 120);

async function findOrCreateSpecies(admin: SupabaseClient, sci: string, commonDe: string | null) {
  const { data: existing } = await admin.from("plant_species")
    .select("id, common_name_de").ilike("scientific_name", sci).limit(1).maybeSingle();
  if (existing) return existing as { id: string; common_name_de: string | null };
  const { data: created, error } = await admin.from("plant_species")
    .insert({ scientific_name: sci, common_name_de: commonDe?.slice(0, 80) ?? null })
    .select("id, common_name_de").single();
  if (error?.code === "23505") {
    const { data: raced } = await admin.from("plant_species")
      .select("id, common_name_de").ilike("scientific_name", sci).limit(1).maybeSingle();
    return raced as { id: string; common_name_de: string | null } | null;
  }
  if (error) throw new Error(`species insert: ${error.message}`);
  return created as { id: string; common_name_de: string | null };
}

async function ensureProfile(ctx: Ctx, speciesId: string): Promise<Response | null> {
  const { data: sp } = await ctx.admin.from("plant_species")
    .select("scientific_name, common_name_de, ai_generated_at").eq("id", speciesId).maybeSingle();
  if (!sp) return json({ error: "species not found" }, 404);
  if (sp.ai_generated_at) return null;

  const r = await reserve(ctx.admin, ctx.userId, "origin", null);
  if (r instanceof Response) return r;
  try {
    const { data, usage } = await generateSpeciesProfile(sp.scientific_name);
    await finish(ctx.admin, r, MODEL_HAIKU, usage);
    await saveSpeciesProfile(ctx.admin, speciesId, sanitizeProfile(data), !!sp.common_name_de);
  } catch (e) {
    console.error("species profile", e instanceof Error ? e.message : String(e));
    if (!(e instanceof AiRefusal)) await release(ctx.admin, r);
    // Profil ist nachholbar; Artbestimmung trotzdem zurückgeben.
  }
  return null;
}

async function speciesOut(admin: SupabaseClient, id: string) {
  const { data } = await admin.from("plant_species").select(SPECIES_OUT).eq("id", id).maybeSingle();
  return data;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  const ctx = await requireUser(req, { aiConsent: true });
  if (ctx instanceof Response) return ctx;
  const body = await readJson(req);
  if (!body) return json({ error: "invalid json" }, 400);

  // Nur Profil nachladen
  if (isUuid(body.species_id) && !body.image_base64) {
    const err = await ensureProfile(ctx, body.species_id);
    if (err) return err;
    return json({ species: await speciesOut(ctx.admin, body.species_id), cached: false });
  }

  // 1. EAN-Cache
  const clientEan = typeof body.ean === "string" ? body.ean.replace(/\D/g, "") : "";
  if (clientEan && isValidGtin(clientEan)) {
    const { data: hit } = await ctx.admin.from("ean_species")
      .select("species_id").eq("ean", clientEan).maybeSingle();
    if (hit) {
      const err = await ensureProfile(ctx, hit.species_id);
      if (err) return err;
      return json({ species: await speciesOut(ctx.admin, hit.species_id), ean: clientEan, cached: true });
    }
  }

  // 2. Foto lesen
  const img = checkImage(body.image_base64);
  if ("error" in img) {
    return json({ error: clientEan ? "ean unknown, image required" : img.error }, 400);
  }

  const r = await reserve(ctx.admin, ctx.userId, "identify", null);
  if (r instanceof Response) return r;

  let scan: Scan;
  try {
    const res = await scanImage(img);
    await finish(ctx.admin, r, res.model, res.usage);
    if (res.refused || !res.scan) throw new AiRefusal(null);
    scan = res.scan;
  } catch (e) {
    if (e instanceof AiRefusal) return json({ error: "refusal" }, 422);
    console.error("species-scan", e instanceof Error ? e.message : String(e));
    await release(ctx.admin, r);
    return json({ error: "scan failed" }, 502);
  }

  const confidence = clamp(scan.confidence, 0, 1, 0);
  const sci = scan.scientific_name ? cleanName(scan.scientific_name) : "";
  const alternatives = (scan.alternatives ?? []).slice(0, 3).map((a) => ({
    scientific_name: cleanName(a.scientific_name), confidence: clamp(a.confidence, 0, 1, 0),
  }));
  const ean = [clientEan, (scan.ean ?? "").replace(/\D/g, "")].find((e) => e && isValidGtin(e)) ?? null;

  // Unter 0,6 nichts anlegen: Nutzer wählt aus Vorschlägen (oder Plant.id-Fallback, siehe Eval).
  if (!sci || sci.split(" ").length < 2 || confidence < 0.6) {
    return json({
      species: null, needs_confirmation: true, source: scan.source, confidence,
      suggestion: sci || null, alternatives, label_text: scan.label_text?.slice(0, 200) ?? null, ean,
    });
  }

  let species: { id: string; common_name_de: string | null } | null;
  try {
    species = await findOrCreateSpecies(ctx.admin, sci, scan.common_name_de);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    return json({ error: "species save failed" }, 500);
  }
  if (!species) return json({ error: "species save failed" }, 500);

  if (ean) {
    await ctx.admin.from("ean_species").upsert({
      ean, species_id: species.id, label_text: scan.label_text?.slice(0, 500) ?? null,
    }, { onConflict: "ean", ignoreDuplicates: true });
  }

  const err = await ensureProfile(ctx, species.id);
  if (err) return err;

  return json({
    species: await speciesOut(ctx.admin, species.id),
    source: scan.source, confidence, cultivar: scan.cultivar?.slice(0, 80) ?? null,
    alternatives, ean, cached: false,
  });
});
