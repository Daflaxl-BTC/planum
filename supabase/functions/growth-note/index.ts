// supabase/functions/growth-note/index.ts
// Wachstumsnotiz zum Zeitraffer: erstes + letztes Foto im Verlauf vergleichen.
// Haiku 5.5 Vision, effort low, Structured Output.
import { finish, quotaInfo, release, reserve } from "../_shared/aiQuota.ts";
import { AiRefusal, assertUsable, claude, MODEL_HAIKU, textOf } from "../_shared/claude.ts";
import { isUuid, json, preflight, readJson, requireUser } from "../_shared/http.ts";
import { downloadPhotoBase64, loadMemberPlant, speciesBlock } from "../_shared/plantContext.ts";

const SYSTEM = `Du vergleichst zwei Fotos derselben Topfpflanze (erstes und neuestes Foto) für einen
Zeitraffer in einer Pflanzen-App. Beschreibe sichtbare Veränderungen: neue Blätter/Triebe, Größe,
Farbe, Blüten/Früchte, Schäden. Ehrlich, freundlich, Deutsch, du-Form. Wenn die Fotos nicht
vergleichbar sind (anderer Winkel, andere Pflanze), sag das in note.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["trend", "note", "changes"],
  properties: {
    trend: { type: "string", enum: ["waechst", "stabil", "rueckgang", "unklar"] },
    note: { type: "string", description: "2–3 Sätze für die Zeitraffer-Ansicht" },
    changes: { type: "array", items: { type: "string" } },
  },
} as const;

type Note = { trend: string; note: string; changes: string[] };
type PhotoRow = { image_url: string; taken_at: string };

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  const ctx = await requireUser(req, { aiConsent: true });
  if (ctx instanceof Response) return ctx;
  const body = await readJson(req);
  if (!body || !isUuid(body.plant_id)) return json({ error: "plant_id required" }, 400);

  const plant = await loadMemberPlant(ctx.admin, body.plant_id, ctx.householdIds);
  if (!plant) return json({ error: "plant not in household" }, 403);

  const base = () =>
    ctx.admin.from("plant_photos").select("image_url, taken_at")
      .eq("plant_id", plant.id).eq("status", "confirmed");
  const [{ data: first }, { data: last }] = await Promise.all([
    base().order("taken_at", { ascending: true }).limit(1).maybeSingle(),
    base().order("taken_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const a = first as PhotoRow | null;
  const b = last as PhotoRow | null;
  if (!a || !b || a.image_url === b.image_url) return json({ error: "need at least two photos" }, 422);

  const [imgA, imgB] = await Promise.all([
    downloadPhotoBase64(ctx.admin, a.image_url), downloadPhotoBase64(ctx.admin, b.image_url),
  ]);
  if (!imgA || !imgB) return json({ error: "photos not readable" }, 422);

  const r = await reserve(ctx.admin, ctx.userId, "growth", plant.id);
  if (r instanceof Response) return r;

  const days = Math.round((Date.parse(b.taken_at) - Date.parse(a.taken_at)) / 86_400_000);
  let note: Note;
  try {
    const msg = await claude().messages.create({
      model: MODEL_HAIKU,
      max_tokens: 600,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: `${speciesBlock(plant.plant_species, plant.detected_species_name)}\nErstes Foto:` },
          { type: "image", source: { type: "base64", media_type: imgA.mediaType, data: imgA.base64 } },
          { type: "text", text: `Neuestes Foto, ${days} Tage später:` },
          { type: "image", source: { type: "base64", media_type: imgB.mediaType, data: imgB.base64 } },
        ],
      }],
    });
    await finish(ctx.admin, r, MODEL_HAIKU, msg.usage);
    assertUsable(msg);
    note = JSON.parse(textOf(msg.content)) as Note;
  } catch (e) {
    if (e instanceof AiRefusal) return json({ error: "refusal" }, 422);
    console.error("growth-note", e instanceof Error ? e.message : String(e));
    await release(ctx.admin, r);
    return json({ error: "growth note failed" }, 502);
  }

  return json({
    trend: note.trend,
    note: note.note.slice(0, 600),
    changes: (note.changes ?? []).slice(0, 5),
    days,
    quota: quotaInfo(r),
  });
});
