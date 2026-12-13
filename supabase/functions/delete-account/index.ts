// Loescht das eigene Konto des eingeloggten Nutzers (App-Store-Pflicht 5.1.1(v)).
//
// Aufruf:
//   POST /functions/v1/delete-account
//   Header: Authorization: Bearer <user-jwt>
//   Body:   { "token": "<6-stelliger Email-OTP-Code>" }
//
// Antwort:
//   { ok: true }
//
// Ablauf & Sicherheit:
//   1. user_id/email kommen aus dem verifizierten JWT (nie aus dem Body).
//   2. Email-Bestaetigung: Der Client hat vorher per supabase.auth.signInWithOtp
//      einen Code an die Konto-Mail geschickt. Dieser Code wird hier
//      SERVERSEITIG mit verifyOtp geprueft — die zurueckgegebene user.id muss
//      der JWT-user.id entsprechen. So kann kein fremdes Konto geloescht und die
//      Bestaetigung nicht clientseitig umgangen werden.
//   3. reassign_before_account_deletion haengt geteilte Pflanzen/Logs auf ein
//      verbleibendes Haushaltsmitglied um (Haushalt bleibt erhalten).
//   4. admin.deleteUser loescht den Auth-User; Cascades raeumen den Rest
//      (profiles, Mitgliedschaften, solo-Pflanzen).
//
// service-role wird ausschliesslich serverseitig verwendet, nie dem Client
// exponiert.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnon = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !supabaseAnon || !serviceKey) {
    return jsonResponse({ error: "supabase env missing" }, 500);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return jsonResponse({ error: "missing authorization header" }, 401);
  }

  let payload: { token?: string } = {};
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: "invalid json body" }, 400);
  }

  const token = payload.token;
  if (!token || typeof token !== "string" || !/^\d{6}$/.test(token.trim())) {
    return jsonResponse({ error: "invalid confirmation code" }, 400);
  }

  // 1. Identitaet aus verifiziertem JWT.
  const userClient = createClient(supabaseUrl, supabaseAnon, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user?.email) {
    return jsonResponse({ error: "not authenticated" }, 401);
  }
  const userId = userData.user.id;
  const email = userData.user.email;

  // 2. Email-Code serverseitig verifizieren. Eigener anon-Client ohne Session,
  //    damit die verifyOtp-Session nicht das aufrufende JWT ueberschreibt.
  const otpClient = createClient(supabaseUrl, supabaseAnon, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: otpData, error: otpErr } = await otpClient.auth.verifyOtp({
    email,
    token: token.trim(),
    type: "email",
  });
  if (otpErr || otpData?.user?.id !== userId) {
    return jsonResponse({ error: "confirmation code invalid or expired" }, 401);
  }

  // 3./4. Daten erhalten, dann Auth-User loeschen — nur service-role.
  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { error: reassignErr } = await adminClient.rpc(
    "reassign_before_account_deletion",
    { p_uid: userId },
  );
  if (reassignErr) {
    console.error("delete-account reassign failed", reassignErr);
    return jsonResponse({ error: "deletion failed" }, 500);
  }

  const { error: delErr } = await adminClient.auth.admin.deleteUser(userId);
  if (delErr) {
    console.error("delete-account deleteUser failed", delErr);
    return jsonResponse({ error: "deletion failed" }, 500);
  }

  return jsonResponse({ ok: true });
});
