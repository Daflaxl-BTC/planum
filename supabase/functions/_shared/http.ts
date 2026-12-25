// supabase/functions/_shared/http.ts
// Gemeinsame Bausteine der KI-Functions: CORS, JSON, Nutzer prüfen, Haushalte.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export type Ctx = { userId: string; admin: SupabaseClient; householdIds: string[]; user: SupabaseClient; authHeader: string };

// Einwilligung in die KI-Funktionen, gespeichert im Konto (user_metadata.ai_consent). Die App fragt
// vor jedem KI-Aufruf; der Server prüft zusätzlich, damit ohne Einwilligung nichts an Anthropic geht,
// auch nicht über eine ältere App-Version oder einen direkten Aufruf (DSGVO Art. 6 Abs. 1 lit. a, Art. 7).
export function hasAiConsent(user: { user_metadata?: Record<string, unknown> } | null | undefined): boolean {
  const c = user?.user_metadata?.ai_consent as { granted?: unknown } | undefined;
  return c?.granted === true;
}

// Liefert Ctx oder eine fertige Fehler-Response. Mit { aiConsent: true } nur bei erteilter Einwilligung.
export async function requireUser(req: Request, opts: { aiConsent?: boolean } = {}): Promise<Ctx | Response> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnon = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !supabaseAnon || !serviceKey) return json({ error: "env missing" }, 500);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "missing authorization header" }, 401);

  const userClient = createClient(supabaseUrl, supabaseAnon, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data, error } = await userClient.auth.getUser();
  if (error || !data?.user) return json({ error: "not authenticated" }, 401);
  if (opts.aiConsent && !hasAiConsent(data.user)) return json({ error: "consent_required" }, 403);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: memberships } = await admin
    .from("household_members").select("household_id").eq("user_id", data.user.id);
  const householdIds = (memberships ?? []).map((m: { household_id: string }) => m.household_id);
  return { userId: data.user.id, admin, householdIds, user: userClient, authHeader };
}

export async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export function preflight(req: Request): Response | null {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  return null;
}

export const isUuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
