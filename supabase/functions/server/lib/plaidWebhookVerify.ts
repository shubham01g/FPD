// Verifies a Plaid webhook (https://plaid.com/docs/api/webhooks/webhook-verification/).
//
// Plaid signs every webhook with a JWT in the Plaid-Verification header:
//   1. the JWT header must say alg ES256 and name a key id (kid);
//   2. the public key for that kid comes from /webhook_verification_key/get
//      (cached here; an unknown kid is fetched again);
//   3. the signature must verify and the token must be at most 5 minutes old;
//   4. its request_body_sha256 claim must equal SHA-256 of the raw body.

import { decodeProtectedHeader, importJWK, jwtVerify, type JWK } from "npm:jose@5.9.6";
import { plaid } from "./plaid.ts";
import { safeEqual } from "./stripe.ts";

export type KeyFetcher = (kid: string) => Promise<JWK | null>;

const keyCache = new Map<string, JWK>();

/** Default fetcher: Plaid's key endpoint, cached by kid. Expired keys are
 *  refused by Plaid's own `expired_at`, so a cached expired key is dropped. */
export const fetchPlaidKey: KeyFetcher = async (kid) => {
  const cached = keyCache.get(kid);
  if (cached) return cached;
  try {
    const res = await plaid<{ key: JWK & { expired_at?: number | null } }>("/webhook_verification_key/get", { key_id: kid });
    if (!res.key || res.key.expired_at) return null;
    keyCache.set(kid, res.key);
    return res.key;
  } catch (err) {
    console.error("plaid webhook: key fetch failed", (err as Error).message);
    return null;
  }
};

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function verifyPlaidWebhook(
  rawBody: string,
  token: string | undefined | null,
  getKey: KeyFetcher = fetchPlaidKey,
  maxAgeSeconds = 300,
): Promise<boolean> {
  if (!token) return false;
  let kid: string | undefined;
  try {
    const header = decodeProtectedHeader(token);
    if (header.alg !== "ES256") return false;
    kid = header.kid;
  } catch {
    return false;
  }
  if (!kid) return false;

  const jwk = await getKey(kid);
  if (!jwk) return false;

  try {
    const key = await importJWK({ ...jwk, alg: "ES256" }, "ES256");
    const { payload } = await jwtVerify(token, key, { algorithms: ["ES256"], maxTokenAge: `${maxAgeSeconds}s` });
    const claimed = typeof payload.request_body_sha256 === "string" ? payload.request_body_sha256 : "";
    return claimed.length > 0 && safeEqual(claimed, await sha256Hex(rawBody));
  } catch {
    return false;
  }
}
