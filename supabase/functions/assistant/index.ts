// supabase/functions/assistant/index.ts
// Planum-Assistent: Fachberatung und Bedienung der App per Chat. Claude Sonnet 5.5 mit Werkzeugen,
// Streaming (SSE). Ein Aufruf = eine Nachricht der Person; der Agent darf bis zu acht Runden mit
// Werkzeugen drehen. Kontingent: eine Assistent-Nachricht je Aufruf, mit Foto zusätzlich eine
// Fotoanalyse. Bestätigungsknöpfe (Pflanze löschen) kommen als { confirm_id } ohne KI-Aufruf.
import { finish, quotaInfo, release, reserve, type Reservation } from "../_shared/aiQuota.ts";
import { AiRefusal, checkImage, claude, MODEL_SONNET, todayBerlin, type Usage } from "../_shared/claude.ts";
import { corsHeaders, isUuid, json, preflight, readJson, requireUser } from "../_shared/http.ts";
import { AGENT_SYSTEM, agentContext } from "../_shared/agent/prompt.ts";
import {
  ACTION_DONE, type AgentCtx, type AgentEvent, type CareAction, deletePlant, type PlantLite, plantDetail, runTool, toolLabel, TOOLS,
} from "../_shared/agent/tools.ts";

const MAX_MESSAGE = 2000;
const HISTORY = 16;
const MAX_TURNS = 8;

type Block = Record<string, unknown> & { type: string };
type Msg = { role: "user" | "assistant"; content: string | Block[] };

function summarize(events: AgentEvent[]): string {
  const parts = events.map((e) => {
    switch (e.type) {
      case "care": return `${e.plant_name} ${ACTION_DONE[e.action as CareAction]} (${new Date(e.at).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin" })})`;
      case "care_deleted": return `Eintrag gelöscht: ${e.plant_name} ${e.action}`;
      case "plant": return `${e.plant_name}: ${e.text}`;
      case "plant_created": return `angelegt: ${e.plant_name}`;
      case "plant_deleted": return `gelöscht: ${e.plant_name}`;
      case "photo": return `Foto gespeichert bei ${e.plant_name}`;
      case "confirm": return `Bestätigung angefragt: ${e.label}`;
      case "info": return e.text;
      default: return "";
    }
  }).filter(Boolean);
  return parts.length ? `\n[Ausgeführt: ${parts.join("; ")}]` : "";
}

function addUsage(a: Usage, b: Partial<Usage> | undefined): Usage {
  if (!b) return a;
  return {
    input_tokens: a.input_tokens + (b.input_tokens ?? 0),
    output_tokens: a.output_tokens + (b.output_tokens ?? 0),
    cache_read_input_tokens: (a.cache_read_input_tokens ?? 0) + (b.cache_read_input_tokens ?? 0),
    cache_creation_input_tokens: (a.cache_creation_input_tokens ?? 0) + (b.cache_creation_input_tokens ?? 0),
  };
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  const auth = await requireUser(req, { aiConsent: true });
  if (auth instanceof Response) return auth;
  const body = await readJson(req);
  if (!body) return json({ error: "invalid json" }, 400);

  const householdId = auth.householdIds[0] ?? null;
  const [{ data: member }, { data: plantRows }] = await Promise.all([
    householdId
      ? auth.admin.from("household_members").select("role").eq("household_id", householdId).eq("user_id", auth.userId).maybeSingle()
      : Promise.resolve({ data: null }),
    auth.admin.from("plants")
      .select(
        "id, nickname, household_id, species_id, location, slot_uuid, photo_url, next_water_due_at, detected_species_name, " +
          "light_condition, water_interval_days, last_watered_at, next_fertilize_due_at, plant_species(common_name_de, scientific_name)",
      )
      .in("household_id", auth.householdIds.length ? auth.householdIds : ["00000000-0000-0000-0000-000000000000"])
      .is("archived_at", null).order("nickname").limit(150),
  ]);
  const rows = (plantRows ?? []) as unknown as (Omit<PlantLite, "art"> & {
    detected_species_name: string | null;
    light_condition: string | null;
    water_interval_days: number | null;
    last_watered_at: string | null;
    next_fertilize_due_at: string | null;
    plant_species: { common_name_de: string | null; scientific_name: string } | null;
  })[];
  const slotIds = rows.map((r) => r.slot_uuid).filter(Boolean) as string[];
  const kinds = new Map<string, string>();
  if (slotIds.length) {
    const { data: slots } = await auth.admin.from("qr_slots").select("uuid, qr_packages(kind)").in("uuid", slotIds);
    for (const s of (slots ?? []) as unknown as { uuid: string; qr_packages: { kind: string } | null }[]) {
      kinds.set(s.uuid, s.qr_packages?.kind ?? "planum");
    }
  }
  const plants = new Map<string, PlantLite>();
  for (const r of rows) {
    plants.set(r.id, {
      id: r.id, nickname: r.nickname, household_id: r.household_id, species_id: r.species_id, location: r.location,
      slot_uuid: r.slot_uuid, photo_url: r.photo_url, next_water_due_at: r.next_water_due_at,
      art: r.plant_species ? (r.plant_species.common_name_de ?? r.plant_species.scientific_name) : r.detected_species_name,
    });
  }
  const isAdmin = ["owner", "admin"].includes((member as { role?: string } | null)?.role ?? "");

  const ctx: AgentCtx = {
    userId: auth.userId, admin: auth.admin, user: auth.user, authHeader: auth.authHeader,
    householdId, householdIds: auth.householdIds, isAdmin, plants, image: null,
    userMessage: "", events: [], changed: false,
  };

  // ---------------------------------------------------------------------
  // Bestätigungsknopf: ohne KI ausführen
  // ---------------------------------------------------------------------
  if (isUuid(body.confirm_id)) {
    const { data: pending } = await auth.admin.from("assistant_pending")
      .select("id, kind, target_id, label").eq("id", body.confirm_id).eq("user_id", auth.userId)
      .is("done_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
    const p = pending as { id: string; kind: string; target_id: string; label: string } | null;
    if (!p) return json({ error: "Diese Bestätigung ist abgelaufen. Bitte noch einmal fragen." }, 410);
    const plant = plants.get(p.target_id);
    if (p.kind !== "delete_plant" || !plant) return json({ error: "Pflanze nicht mehr vorhanden." }, 404);
    const result = JSON.parse(await deletePlant(ctx, plant, p.id)) as { ok: boolean; fehler?: string };
    const text = result.ok ? `${plant.nickname} ist gelöscht.` : `Das Löschen ging nicht: ${result.fehler ?? "unbekannter Fehler"}.`;
    const { error: saveError } = await auth.admin.from("assistant_messages").insert({
      user_id: auth.userId, household_id: householdId, role: "assistant", content: text, events: ctx.events, has_image: false,
    });
    if (saveError) console.error("assistant_messages", saveError.message);
    return json({ text, events: ctx.events, changed: ctx.changed });
  }

  // ---------------------------------------------------------------------
  // Nachricht
  // ---------------------------------------------------------------------
  let message = typeof body.message === "string" ? body.message.trim() : "";
  if (message.length > MAX_MESSAGE) return json({ error: `message too long (max ${MAX_MESSAGE})` }, 400);
  let image: AgentCtx["image"] = null;
  if (body.image_base64 != null) {
    const checked = checkImage(body.image_base64);
    if ("error" in checked) return json({ error: checked.error }, 400);
    image = { base64: checked.base64, mediaType: checked.mediaType };
  }
  if (!message && !image) return json({ error: "message required" }, 400);
  if (!message && image) message = "Was siehst du auf dem Foto?";
  const currentPlant = isUuid(body.plant_id) ? plants.get(body.plant_id) ?? null : null;
  ctx.image = image;
  ctx.userMessage = message;

  const reservations: Reservation[] = [];
  const r = await reserve(auth.admin, auth.userId, "chat", currentPlant?.id ?? null);
  if (r instanceof Response) return r;
  reservations.push(r);
  if (image) {
    const rd = await reserve(auth.admin, auth.userId, "diagnose", currentPlant?.id ?? null);
    if (rd instanceof Response) {
      await release(auth.admin, r);
      return rd;
    }
    reservations.push(rd);
  }
  const askedAt = new Date();

  // Verlauf: abwechselnd, beginnt mit user
  // Je Pflanze ein eigener Gesprächsfaden, dazu ein allgemeiner Faden (plant_id null).
  let histQuery = auth.admin.from("assistant_messages")
    .select("role, content, events, has_image").eq("user_id", auth.userId);
  histQuery = currentPlant ? histQuery.eq("plant_id", currentPlant.id) : histQuery.is("plant_id", null);
  const { data: hist } = await histQuery.order("created_at", { ascending: false }).limit(HISTORY);
  const history: Msg[] = [];
  for (const h of ((hist ?? []) as { role: "user" | "assistant"; content: string; events: AgentEvent[]; has_image: boolean }[]).reverse()) {
    const text = h.role === "assistant"
      ? `${h.content}${summarize(h.events ?? [])}`
      : `${h.has_image ? "[Foto angehängt] " : ""}${h.content}`;
    const last = history[history.length - 1];
    if (last && last.role === h.role) last.content = `${last.content}\n\n${text}`;
    else history.push({ role: h.role, content: text });
  }
  while (history.length && history[0].role !== "user") history.shift();
  if (history.length && history[history.length - 1].role === "user") history.pop();

  const short = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", day: "numeric", month: "short" }) : null;
  const extra = new Map(rows.map((r) => [r.id, r]));
  const detail = currentPlant ? await plantDetail(ctx, currentPlant.id, 10).catch(() => null) : null;

  const contextText = agentContext({
    today: todayBerlin(askedAt),
    nowIso: askedAt.toISOString(),
    plants: [...plants.values()].map((p) => {
      const r = extra.get(p.id);
      return {
        id: p.id, name: p.nickname, art: p.art, standort: p.location,
        licht: r?.light_condition ?? null,
        sticker: p.slot_uuid ? (kinds.get(p.slot_uuid) === "eigen" ? "eigener" : "PlanumPlants") : "keiner",
        rhythmus: r?.water_interval_days ? `fest alle ${r.water_interval_days} Tage` : "automatisch",
        zuletzt_gegossen: short(r?.last_watered_at ?? null),
        giessen_faellig: short(p.next_water_due_at),
        duengen_faellig: short(r?.next_fertilize_due_at ?? null),
      };
    }),
    currentPlant: currentPlant ? `${currentPlant.nickname} (id ${currentPlant.id})` : null,
    currentPlantDetail: detail,
    isOwnerOrAdmin: isAdmin,
    hasImage: !!image,
  });

  const userContent: Block[] = [];
  if (image) userContent.push({ type: "image", source: { type: "base64", media_type: image.mediaType, data: image.base64 } });
  userContent.push({ type: "text", text: message });
  const messages: Msg[] = [...history, { role: "user", content: userContent }];

  const enc = new TextEncoder();
  // Wechselt die Person den Reiter oder schließt die App, bricht die Verbindung ab. Die Antwort läuft
  // trotzdem zu Ende und landet im Verlauf; Senden an einen geschlossenen Strom wird still übergangen.
  let clientGone = false;
  const send = (c: ReadableStreamDefaultController<Uint8Array>, ev: Record<string, unknown>) => {
    if (clientGone) return;
    try {
      c.enqueue(enc.encode(`data: ${JSON.stringify(ev)}\n\n`));
    } catch {
      clientGone = true;
    }
  };

  const run = async (c: ReadableStreamDefaultController<Uint8Array>) => {
    {
      let answer = "";
      let usage: Usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
      ctx.onIdentifyUsage = (u) => { usage = addUsage(usage, u as Usage); };
      let sentEvents = 0;
      try {
        for (let turn = 0; turn < MAX_TURNS; turn++) {
          const s = claude().messages.stream({
            model: MODEL_SONNET,
            max_tokens: 4096,
            output_config: { effort: "medium" },
            cache_control: { type: "ephemeral" },
            system: [
              { type: "text", text: AGENT_SYSTEM, cache_control: { type: "ephemeral" } },
              { type: "text", text: contextText },
            ],
            tools: TOOLS as unknown as never,
            messages: messages as unknown as never,
          });
          let turnText = "";
          for await (const ev of s) {
            if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
              if (!turnText && answer) {
                answer += "\n\n";
                send(c, { type: "delta", text: "\n\n" });
              }
              turnText += ev.delta.text;
              answer += ev.delta.text;
              send(c, { type: "delta", text: ev.delta.text });
            }
          }
          const final = await s.finalMessage();
          usage = addUsage(usage, final.usage as Usage);
          if (final.stop_reason === "refusal") throw new AiRefusal(final.stop_details?.category ?? null);
          if (final.stop_reason !== "tool_use") break;

          const toolUses = (final.content as unknown as Block[]).filter((b) => b.type === "tool_use") as
            (Block & { id: string; name: string; input: Record<string, unknown> })[];
          const results: Block[] = [];
          for (const tu of toolUses) {
            send(c, { type: "tool", label: toolLabel(tu.name) });
            let out: string;
            try {
              out = await runTool(ctx, tu.name, tu.input ?? {});
            } catch (e) {
              console.error("tool", tu.name, e instanceof Error ? e.message : String(e));
              out = JSON.stringify({ ok: false, fehler: "Werkzeug gerade nicht verfügbar" });
            }
            results.push({ type: "tool_result", tool_use_id: tu.id, content: out });
          }
          if (ctx.events.length > sentEvents) {
            send(c, { type: "events", events: ctx.events.slice(sentEvents) });
            sentEvents = ctx.events.length;
          }
          messages.push({ role: "assistant", content: final.content as unknown as Block[] });
          messages.push({ role: "user", content: results });
        }

        if (!answer.trim()) answer = ctx.events.length ? "Erledigt." : "Dazu habe ich gerade keine Antwort.";
        await finish(auth.admin, reservations[0], MODEL_SONNET, usage);
        for (const extra of reservations.slice(1)) {
          await finish(auth.admin, extra, MODEL_SONNET, { input_tokens: 0, output_tokens: 0 });
        }
        // Beide Zeilen mit allen Spalten: Bei einer Sammeleinfügung setzt PostgREST fehlende Felder auf
        // null statt auf ihren Standardwert, und events/has_image sind not null. Bis 25.12.2026 scheiterte
        // daran jedes Speichern, der Verlauf blieb leer.
        const { error: saveError } = await auth.admin.from("assistant_messages").insert([
          {
            user_id: auth.userId, household_id: householdId, plant_id: currentPlant?.id ?? null, role: "user",
            content: message.slice(0, 8000), events: [], has_image: !!image, created_at: askedAt.toISOString(),
          },
          {
            user_id: auth.userId, household_id: householdId, plant_id: currentPlant?.id ?? null, role: "assistant",
            content: answer.slice(0, 8000), events: ctx.events, has_image: false, created_at: new Date().toISOString(),
          },
        ]);
        if (saveError) console.error("assistant_messages", saveError.message);
        send(c, { type: "done", quota: quotaInfo(reservations[0]), changed: ctx.changed });
      } catch (e) {
        if (ctx.events.length > sentEvents) send(c, { type: "events", events: ctx.events.slice(sentEvents) });
        if (e instanceof AiRefusal) {
          await finish(auth.admin, reservations[0], MODEL_SONNET, usage);
          send(c, { type: "error", code: "refusal", message: "Dabei kann ich nicht helfen." });
        } else {
          console.error("assistant", e instanceof Error ? e.message : String(e));
          if (!answer && !ctx.events.length) for (const res of reservations) await release(auth.admin, res);
          else await finish(auth.admin, reservations[0], MODEL_SONNET, usage);
          send(c, { type: "error", code: "failed", message: "Der Assistent ist gerade nicht erreichbar.", changed: ctx.changed });
        }
      } finally {
        try { c.close(); } catch { /* Client schon weg */ }
      }
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      clientGone = true;
    },
    start(c) {
      const work = run(c);
      (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime?.waitUntil(work);
      return work;
    },
  });

  return new Response(stream, {
    headers: { ...corsHeaders, "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
  });
});
