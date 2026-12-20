// supabase/functions/_shared/aiQuota.ts
// Atomare KI-Kontingente über die SQL-Funktionen aus Migration 15.
// Ablauf je KI-Call: reserve() -> Call -> finish() oder release().
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { costMicros, type Usage } from "./claude.ts";
import { json } from "./http.ts";

export type AiKind = "identify" | "origin" | "care_query" | "diagnose" | "chat" | "briefing" | "growth";

export type Reservation = {
  usageId: number;
  used: number;
  quota: number;
  resetsAt: string;
  tier: string;
};

// Liefert Reservation oder eine 429-Response mit Restlaufzeit.
export async function reserve(
  admin: SupabaseClient, userId: string, kind: AiKind, plantId: string | null = null,
): Promise<Reservation | Response> {
  const { data, error } = await admin.rpc("consume_ai_quota", {
    p_user_id: userId, p_kind: kind, p_plant_id: plantId,
  });
  if (error) {
    console.error("consume_ai_quota", error.message);
    return json({ error: "quota check failed" }, 500);
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.allowed) {
    return json({
      error: "quota exceeded",
      kind,
      used: row?.used ?? null,
      quota: row?.quota ?? null,
      retryAt: row?.resets_at ?? null,
      tier: row?.tier ?? null,
      credits: row?.credits ?? 0,
      cost: row?.cost ?? null,
    }, 429);
  }
  return { usageId: row.usage_id, used: row.used, quota: row.quota, resetsAt: row.resets_at, tier: row.tier };
}

export async function finish(admin: SupabaseClient, r: Reservation, model: string, usage: Usage) {
  const { error } = await admin.rpc("finish_ai_usage", {
    p_usage_id: r.usageId,
    p_model: model,
    p_input_tokens: usage.input_tokens,
    p_output_tokens: usage.output_tokens,
    p_cache_read_tokens: usage.cache_read_input_tokens ?? 0,
    p_cache_write_tokens: usage.cache_creation_input_tokens ?? 0,
    p_cost_usd_micros: costMicros(model, usage),
  });
  if (error) console.error("finish_ai_usage", error.message);
}

// Anbieter mit Festpreis je Anfrage (Plant.id)
export async function finishFlat(admin: SupabaseClient, r: Reservation, model: string, costMicros: number) {
  const { error } = await admin.rpc("finish_ai_usage", {
    p_usage_id: r.usageId, p_model: model,
    p_input_tokens: 0, p_output_tokens: 0, p_cache_read_tokens: 0, p_cache_write_tokens: 0,
    p_cost_usd_micros: costMicros,
  });
  if (error) console.error("finish_ai_usage", error.message);
}

export async function release(admin: SupabaseClient, r: Reservation) {
  const { error } = await admin.rpc("release_ai_usage", { p_usage_id: r.usageId });
  if (error) console.error("release_ai_usage", error.message);
}

export function quotaInfo(r: Reservation) {
  return { used: r.used, quota: r.quota, resetsAt: r.resetsAt, tier: r.tier };
}
