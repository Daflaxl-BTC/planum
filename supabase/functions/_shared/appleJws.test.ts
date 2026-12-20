// deno test --allow-net --no-config supabase/functions/_shared/appleJws.test.ts
import * as x509 from "npm:@peculiar/x509@1.12.3";
import { JwsError, verifyAppleJws } from "./appleJws.ts";

const crypto = globalThis.crypto;
x509.cryptoProvider.set(crypto);
const enc = (b: ArrayBuffer | Uint8Array) => {
  const bytes = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = "";
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s);
};
const b64u = (s: string) => s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const der = (c: x509.X509Certificate) => enc(c.rawData);

async function chain(opts: { leafOid?: boolean; interOid?: boolean } = {}) {
  const p384 = { name: "ECDSA", namedCurve: "P-384" };
  const p256 = { name: "ECDSA", namedCurve: "P-256" };
  const rootKeys = await crypto.subtle.generateKey(p384, true, ["sign", "verify"]);
  const interKeys = await crypto.subtle.generateKey(p384, true, ["sign", "verify"]);
  const leafKeys = await crypto.subtle.generateKey(p256, true, ["sign", "verify"]);
  const nb = new Date(Date.now() - 86_400_000), na = new Date(Date.now() + 365 * 86_400_000);
  const root = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: "01", name: "CN=Test Root", notBefore: nb, notAfter: na, keys: rootKeys,
    signingAlgorithm: { name: "ECDSA", hash: "SHA-384" },
    extensions: [new x509.BasicConstraintsExtension(true, undefined, true)],
  });
  const inter = await x509.X509CertificateGenerator.create({
    serialNumber: "02", subject: "CN=Test Inter", issuer: root.subject, notBefore: nb, notAfter: na,
    publicKey: interKeys.publicKey, signingKey: rootKeys.privateKey, signingAlgorithm: { name: "ECDSA", hash: "SHA-384" },
    extensions: [
      new x509.BasicConstraintsExtension(true, 0, true),
      ...(opts.interOid === false ? [] : [new x509.Extension("1.2.840.113635.100.6.2.1", false, new Uint8Array([5, 0]))]),
    ],
  });
  const leaf = await x509.X509CertificateGenerator.create({
    serialNumber: "03", subject: "CN=Test Leaf", issuer: inter.subject, notBefore: nb, notAfter: na,
    publicKey: leafKeys.publicKey, signingKey: interKeys.privateKey, signingAlgorithm: { name: "ECDSA", hash: "SHA-384" },
    extensions: opts.leafOid === false ? [] : [new x509.Extension("1.2.840.113635.100.6.11.1", false, new Uint8Array([5, 0]))],
  });
  return { root, inter, leaf, leafKey: leafKeys.privateKey };
}

async function sign(c: Awaited<ReturnType<typeof chain>>, payload: Record<string, unknown>) {
  const header = b64u(btoa(JSON.stringify({ alg: "ES256", x5c: [der(c.leaf), der(c.inter), der(c.root)] })));
  const body = b64u(btoa(unescape(encodeURIComponent(JSON.stringify(payload)))));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, c.leafKey, new TextEncoder().encode(`${header}.${body}`));
  return `${header}.${body}.${b64u(enc(sig))}`;
}

const assert = (c: unknown, msg: string) => { if (!c) throw new Error(msg); };
async function rejects(p: Promise<unknown>, re: RegExp) {
  try { await p; } catch (e) { assert(e instanceof JwsError && re.test(e.message), `falscher Fehler: ${e}`); return; }
  throw new Error("hätte abgelehnt werden müssen");
}

Deno.test("gültige Kette und Signatur", async () => {
  const c = await chain();
  const jws = await sign(c, { productId: "de.planumplants.guthaben.100", appAccountToken: "abc" });
  const out = await verifyAppleJws<{ productId: string }>(jws, { rootB64: der(c.root) });
  assert(out.productId === "de.planumplants.guthaben.100", "Payload falsch");
});

Deno.test("echte Apple-Wurzel verlangt", async () => {
  const c = await chain();
  await rejects(verifyAppleJws(await sign(c, { a: 1 })), /Wurzelzertifikat/);
});

Deno.test("manipulierte Nutzdaten", async () => {
  const c = await chain();
  const jws = await sign(c, { points: 100 });
  const [h, , s] = jws.split(".");
  const forged = `${h}.${b64u(btoa(JSON.stringify({ points: 100000 })))}.${s}`;
  await rejects(verifyAppleJws(forged, { rootB64: der(c.root) }), /Signatur/);
});

Deno.test("fehlende Apple-Kennung im Blattzertifikat", async () => {
  const c = await chain({ leafOid: false });
  await rejects(verifyAppleJws(await sign(c, { a: 1 }), { rootB64: der(c.root) }), /Blattzertifikat/);
});

Deno.test("fremd signiertes Zwischenzertifikat", async () => {
  const a = await chain(), b = await chain();
  const header = b64u(btoa(JSON.stringify({ alg: "ES256", x5c: [der(a.leaf), der(a.inter), der(b.root)] })));
  const body = b64u(btoa(JSON.stringify({ a: 1 })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, a.leafKey, new TextEncoder().encode(`${header}.${body}`));
  await rejects(verifyAppleJws(`${header}.${body}.${b64u(enc(sig))}`, { rootB64: der(b.root) }), /Zwischenzertifikat/);
});
