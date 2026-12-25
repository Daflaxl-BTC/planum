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
//   4. purge_solo_households loescht Haushalte, in denen der Nutzer allein war
//      (Pflanzen, Logs, Fotos, Chats kaskadieren; Sticker-Pakete werden frei).
//   5. admin.deleteUser loescht den Auth-User; Cascades raeumen den Rest.
//   6. Storage-Ordner {household_id}/ der geloeschten Haushalte werden geleert.
//
// service-role wird ausschliesslich serverseitig verwendet, nie dem Client
// exponiert.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { processStorageTrash } from "../_shared/storageTrash.ts";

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

  // Haushalte ohne weitere Mitglieder löschen (Pflanzen, Logs, Fotos, Chats kaskadieren).
  const { data: purged, error: purgeErr } = await adminClient.rpc("purge_solo_households", { p_uid: userId });
  if (purgeErr) {
    console.error("delete-account purge failed", purgeErr.message);
    return jsonResponse({ error: "deletion failed" }, 500);
  }

  const { error: delErr } = await adminClient.auth.admin.deleteUser(userId);
  if (delErr) {
    console.error("delete-account deleteUser failed", delErr.message);
    return jsonResponse({ error: "deletion failed" }, 500);
  }

  // Dateispeicher: vorgemerkte Fotos der gelöschten Pflanzen (Migration 30), die Ordner
  // {household_id}/ der gelöschten Haushalte und nicht mehr verwendete Dateien in {user_id}/.
  // Fehler hier brechen die Löschung nicht ab (Konto ist schon weg), werden aber geloggt.
  const householdIds = ((purged ?? []) as string[]).filter(Boolean);
  let removed = 0;
  try {
    if (householdIds.length) removed += (await processStorageTrash(adminClient, householdIds)).removed;
  } catch (e) {
    console.error("delete-account storage trash", e instanceof Error ? e.message : String(e));
  }
  for (const hid of householdIds) {
    try {
      removed += await removeFolder(adminClient, "plants", hid);
    } catch (e) {
      console.error("delete-account storage cleanup", hid, e instanceof Error ? e.message : String(e));
    }
  }
  try {
    removed += await removeUnreferenced(adminClient, userId);
  } catch (e) {
    console.error("delete-account user folder", e instanceof Error ? e.message : String(e));
  }

  return jsonResponse({ ok: true, households_removed: householdIds.length, files_removed: removed });
});

// Eigene Uploads liegen unter {user_id}/. Was eine Pflanze eines weiterbestehenden Haushalts noch
// als Foto nutzt, bleibt; alles andere wird gelöscht.
// deno-lint-ignore no-explicit-any
async function removeUnreferenced(admin: any, userId: string): Promise<number> {
  const files = await listFolder(admin, "plants", userId);
  if (!files.length) return 0;
  const used = new Set<string>();
  const pattern = `%/storage/v1/object/public/plants/${userId}/%`;
  const [{ data: plants }, { data: photos }] = await Promise.all([
    admin.from("plants").select("photo_url").like("photo_url", pattern),
    admin.from("plant_photos").select("image_url").like("image_url", pattern),
  ]);
  for (const r of [...(plants ?? []).map((p: { photo_url: string }) => p.photo_url), ...(photos ?? []).map((p: { image_url: string }) => p.image_url)]) {
    const m = String(r).match(/\/storage\/v1\/object\/public\/plants\/([^?#]+)/);
    if (m) used.add(m[1]);
  }
  const gone = files.filter((f) => !used.has(f));
  for (let i = 0; i < gone.length; i += 100) {
    const { error } = await admin.storage.from("plants").remove(gone.slice(i, i + 100));
    if (error) throw error;
  }
  return gone.length;
}

// Listet alle Dateien unter prefix/ rekursiv (Storage kennt keine echten Ordner).
// deno-lint-ignore no-explicit-any
async function listFolder(admin: any, bucket: string, prefix: string): Promise<string[]> {
  const files: string[] = [];
  const queue = [prefix];
  while (queue.length) {
    const dir = queue.shift()!;
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await admin.storage.from(bucket).list(dir, { limit: 100, offset });
      if (error) throw error;
      if (!data?.length) break;
      for (const item of data as { name: string; id: string | null }[]) {
        const path = `${dir}/${item.name}`;
        if (item.id === null) queue.push(path); // Unterordner
        else files.push(path);
      }
      if (data.length < 100) break;
    }
  }
  return files;
}

// deno-lint-ignore no-explicit-any
async function removeFolder(admin: any, bucket: string, prefix: string): Promise<number> {
  const files = await listFolder(admin, bucket, prefix);
  for (let i = 0; i < files.length; i += 100) {
    const { error } = await admin.storage.from(bucket).remove(files.slice(i, i + 100));
    if (error) throw error;
  }
  return files.length;
}
