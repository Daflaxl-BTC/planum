// supabase/functions/storage-cleanup/index.ts
// Räumt Fotodateien gelöschter Pflanzen aus dem Dateispeicher (Migration 30).
// Aufruf durch die App nach dem Löschen einer Pflanze (nur eigene Haushalte) oder mit dem Geheimnis
// STORAGE_CLEANUP_SECRET im Kopf x-cleanup-secret für einen Lauf über alles (Zeitplan).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { json, preflight, requireUser } from "../_shared/http.ts";
import { processStorageTrash } from "../_shared/storageTrash.ts";

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  const secret = Deno.env.get("STORAGE_CLEANUP_SECRET");
  const given = req.headers.get("x-cleanup-secret");
  if (secret && given) {
    if (!safeEqual(secret, given)) return json({ error: "forbidden" }, 403);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    try {
      return json({ ok: true, ...(await processStorageTrash(admin, null, 500)) });
    } catch (e) {
      console.error("storage-cleanup", e instanceof Error ? e.message : String(e));
      return json({ error: "cleanup failed" }, 500);
    }
  }

  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;
  if (!auth.householdIds.length) return json({ ok: true, removed: 0, kept: 0 });
  try {
    return json({ ok: true, ...(await processStorageTrash(auth.admin, auth.householdIds)) });
  } catch (e) {
    console.error("storage-cleanup", e instanceof Error ? e.message : String(e));
    return json({ error: "cleanup failed" }, 500);
  }
});
