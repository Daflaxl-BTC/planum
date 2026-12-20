// supabase/functions/_shared/appleJws.ts
// Prüft signierte StoreKit-2-Daten (JWS) ohne Online-Abfrage: Zertifikatskette im x5c-Header
// muss bei der eingebetteten Apple Root CA - G3 enden (SHA-256 63:34:3A:BF:...:91:79), Zwischen- und
// Blattzertifikat tragen Apples Kennungen, die Signatur (ES256) passt zum Blattzertifikat.
import * as x509 from "npm:@peculiar/x509@1.12.3";

const APPLE_ROOT_G3_B64 = "MIICQzCCAcmgAwIBAgIILcX8iNLFS5UwCgYIKoZIzj0EAwMwZzEbMBkGA1UEAwwSQXBwbGUgUm9vdCBDQSAtIEczMSYwJAYDVQQLDB1BcHBsZSBDZXJ0aWZpY2F0aW9uIEF1dGhvcml0eTETMBEGA1UECgwKQXBwbGUgSW5jLjELMAkGA1UEBhMCVVMwHhcNMTQwNDMwMTgxOTA2WhcNMzkwNDMwMTgxOTA2WjBnMRswGQYDVQQDDBJBcHBsZSBSb290IENBIC0gRzMxJjAkBgNVBAsMHUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9yaXR5MRMwEQYDVQQKDApBcHBsZSBJbmMuMQswCQYDVQQGEwJVUzB2MBAGByqGSM49AgEGBSuBBAAiA2IABJjpLz1AcqTtkyJygRMc3RCV8cWjTnHcFBbZDuWmBSp3ZHtfTjjTuxxEtX/1H7YyYl3J6YRbTzBPEVoA/VhYDKX1DyxNB0cTddqXl5dvMVztK517IDvYuVTZXpmkOlEKMaNCMEAwHQYDVR0OBBYEFLuw3qFYM4iapIqZ3r6966/ayySrMA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2gAMGUCMQCD6cHEFl4aXTQY2e3v9GwOAEZLuN+yRhHFD/3meoyhpmvOwgPUnPWTxnS4at+qIxUCMG1mihDK1A3UT82NQz60imOlM27jbdoXt2QfyFMm+YhidDkLF1vLUagM6BgD56KyKA==";
const OID_LEAF = "1.2.840.113635.100.6.11.1";
const OID_INTERMEDIATE = "1.2.840.113635.100.6.2.1";

const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const equalBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

export class JwsError extends Error {}

export async function verifyAppleJws<T = Record<string, unknown>>(
  jws: string,
  opts: { rootB64?: string; at?: Date } = {},
): Promise<T> {
  const parts = jws.split(".");
  if (parts.length !== 3) throw new JwsError("kein JWS");
  const header = JSON.parse(new TextDecoder().decode(b64u(parts[0]))) as { alg?: string; x5c?: string[] };
  if (header.alg !== "ES256") throw new JwsError("unerwarteter Algorithmus");
  if (!Array.isArray(header.x5c) || header.x5c.length !== 3) throw new JwsError("Zertifikatskette fehlt");
  const [leaf, inter, root] = header.x5c.map((c) => new x509.X509Certificate(b64(c)));
  const trusted = b64(opts.rootB64 ?? APPLE_ROOT_G3_B64);
  if (!equalBytes(new Uint8Array(root.rawData), trusted)) throw new JwsError("Wurzelzertifikat ist nicht Apple Root CA - G3");
  if (!leaf.getExtension(OID_LEAF)) throw new JwsError("Blattzertifikat ohne Apple-Kennung");
  if (!inter.getExtension(OID_INTERMEDIATE)) throw new JwsError("Zwischenzertifikat ohne Apple-Kennung");
  const at = opts.at ?? new Date();
  const crypto = globalThis.crypto;
  if (!(await inter.verify({ publicKey: root, date: at }, crypto))) throw new JwsError("Zwischenzertifikat ungültig");
  if (!(await leaf.verify({ publicKey: inter, date: at }, crypto))) throw new JwsError("Blattzertifikat ungültig");
  const key = await leaf.publicKey.export({ name: "ECDSA", namedCurve: "P-256" }, ["verify"], crypto);
  const ok = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" }, key, b64u(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!ok) throw new JwsError("Signatur ungültig");
  return JSON.parse(new TextDecoder().decode(b64u(parts[1]))) as T;
}
