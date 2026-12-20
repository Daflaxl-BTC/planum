// supabase/functions/credits/index.ts
// KI-Guthaben (In-App-Kauf, Verbrauchsartikel). Ohne Online-Abfrage bei Apple:
//   POST { jws }            mit Nutzer-JWT: signierte StoreKit-2-Transaktion prüfen, Punkte gutschreiben
//                           (idempotent je transactionId). Antwort { granted, balance, points }.
//   POST { signedPayload }  App Store Server Notifications V2 (ohne JWT): Erstattung oder Widerruf
//                           bucht die Punkte zurück.
// Geprüft wird: Kette bis Apple Root CA - G3, Bundle-ID, App-ID (Production), Produkt, Typ,
// appAccountToken = Nutzer-ID, kein Widerruf.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { JwsError, verifyAppleJws } from "../_shared/appleJws.ts";
import { json, preflight, readJson, requireUser } from "../_shared/http.ts";

const BUNDLE_ID = "de.planumplants.app";
const APP_APPLE_ID = 6790192019;
export const PRODUCTS: Record<string, number> = {
  "de.planumplants.guthaben.100": 100,
  "de.planumplants.guthaben.220": 220,
  "de.planumplants.guthaben.340": 340,
};

type Txn = {
  transactionId: string;
  originalTransactionId?: string;
  bundleId: string;
  productId: string;
  purchaseDate: number;
  type: string;
  appAccountToken?: string;
  environment: string;
  price?: number;
  currency?: string;
  storefront?: string;
  revocationDate?: number;
};

type Notification = {
  notificationType: string;
  subtype?: string;
  data?: { bundleId?: string; appAppleId?: number; environment?: string; signedTransactionInfo?: string };
};

function admin() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function checkTxn(t: Txn): string | null {
  if (t.bundleId !== BUNDLE_ID) return "falsche App";
  if (!PRODUCTS[t.productId]) return "unbekanntes Produkt";
  if (t.type !== "Consumable") return "kein Verbrauchsartikel";
  if (t.revocationDate) return "Kauf wurde widerrufen";
  if (!["Production", "Sandbox"].includes(t.environment)) return "unbekannte Umgebung";
  return null;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  const body = await readJson(req);
  if (!body) return json({ error: "invalid json" }, 400);

  // -------------------------------------------------------------------
  // App Store Server Notifications V2
  // -------------------------------------------------------------------
  if (typeof body.signedPayload === "string") {
    try {
      const n = await verifyAppleJws<Notification>(body.signedPayload);
      if (n.data?.bundleId !== BUNDLE_ID) return json({ ok: true });
      if (n.data?.environment === "Production" && n.data?.appAppleId !== APP_APPLE_ID) return json({ ok: true });
      if ((n.notificationType === "REFUND" || n.notificationType === "REVOKE") && n.data?.signedTransactionInfo) {
        const t = await verifyAppleJws<Txn>(n.data.signedTransactionInfo);
        const { error } = await admin().rpc("revoke_credit_purchase", {
          p_transaction_id: String(t.transactionId),
          p_revoked_at: t.revocationDate ? new Date(t.revocationDate).toISOString() : new Date().toISOString(),
        });
        if (error) {
          console.error("revoke_credit_purchase", error.message);
          return json({ error: "retry" }, 500);
        }
      }
      return json({ ok: true });
    } catch (e) {
      console.error("notification", e instanceof Error ? e.message : String(e));
      return json({ error: "invalid notification" }, 400);
    }
  }

  // -------------------------------------------------------------------
  // Kauf aus der App
  // -------------------------------------------------------------------
  const ctx = await requireUser(req);
  if (ctx instanceof Response) return ctx;
  if (typeof body.jws !== "string" || body.jws.length > 20_000) return json({ error: "jws required" }, 400);

  let t: Txn;
  try {
    t = await verifyAppleJws<Txn>(body.jws);
  } catch (e) {
    const msg = e instanceof JwsError ? e.message : "Prüfung fehlgeschlagen";
    console.error("credits verify", msg);
    return json({ error: msg }, 400);
  }
  const problem = checkTxn(t);
  if (problem) return json({ error: problem }, 422);
  if ((t.appAccountToken ?? "").toLowerCase() !== ctx.userId.toLowerCase()) {
    return json({ error: "Kauf gehört zu einem anderen Konto" }, 403);
  }

  const points = PRODUCTS[t.productId];
  const { data, error } = await ctx.admin.rpc("grant_credit_purchase", {
    p_user_id: ctx.userId,
    p_transaction_id: String(t.transactionId),
    p_original_id: t.originalTransactionId ? String(t.originalTransactionId) : null,
    p_product_id: t.productId,
    p_points: points,
    p_environment: t.environment,
    p_purchased_at: new Date(t.purchaseDate).toISOString(),
    p_price_micros: typeof t.price === "number" ? Math.round(t.price * 1000) : null,
    p_currency: t.currency ?? null,
    p_storefront: t.storefront ?? null,
  });
  if (error) {
    console.error("grant_credit_purchase", error.message);
    return json({ error: "Gutschrift fehlgeschlagen" }, 500);
  }
  const row = (Array.isArray(data) ? data[0] : data) as { granted: boolean; balance: number };
  return json({ granted: row.granted, balance: row.balance, points });
});
