// Entfernt vorgemerkte Fotodateien (storage_trash, Migration 30) aus dem Bucket "plants".
// Gelöscht wird nur, worauf keine Pflanze und kein Fotoeintrag mehr zeigt.
// deno-lint-ignore no-explicit-any
type Admin = any;

export async function processStorageTrash(admin: Admin, householdIds: string[] | null, limit = 200): Promise<{ removed: number; kept: number }> {
  let removed = 0;
  let kept = 0;
  for (let round = 0; round < 10; round++) {
    const { data, error } = await admin.rpc("storage_trash_batch", { p_household_ids: householdIds, p_limit: limit });
    if (error) throw new Error(`storage_trash_batch: ${error.message}`);
    const rows = (data ?? []) as { id: number; path: string; still_used: boolean }[];
    if (!rows.length) break;
    const toRemove = [...new Set(rows.filter((r) => !r.still_used).map((r) => r.path))];
    for (let i = 0; i < toRemove.length; i += 100) {
      const { error: rmErr } = await admin.storage.from("plants").remove(toRemove.slice(i, i + 100));
      if (rmErr) throw new Error(`storage remove: ${rmErr.message}`);
    }
    const { error: delErr } = await admin.from("storage_trash").delete().in("id", rows.map((r) => r.id));
    if (delErr) throw new Error(`storage_trash delete: ${delErr.message}`);
    removed += toRemove.length;
    kept += rows.length - toRemove.length;
    if (rows.length < limit) break;
  }
  return { removed, kept };
}
