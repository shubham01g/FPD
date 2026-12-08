// AES-256-GCM encrypt/decrypt for storing enterprise API key secrets so they
// can be revealed again later (as opposed to the usual "show once" pattern —
// the tradeoff here is explicit: it lets an admin retrieve a lost key without
// revoking it, at the cost of the raw secret being recoverable from the
// database if it were ever compromised, since a stored encryption key can
// reverse it. Only ever call this from admin-authenticated routes.
const _keys = new Map<string, CryptoKey>();

/** The AES key derived from the named secret. ENTERPRISE_KEY_ENCRYPTION_SECRET
 *  is the default; Plaid access tokens use PLAID_TOKEN_ENCRYPTION_SECRET so the
 *  two can be rotated (or exposed) independently. */
async function getKey(envName = "ENTERPRISE_KEY_ENCRYPTION_SECRET"): Promise<CryptoKey> {
  const cached = _keys.get(envName);
  if (cached) return cached;
  const secret = Deno.env.get(envName);
  if (!secret) {
    throw new Error(`${envName} is not configured (set via \`supabase secrets set\`)`);
  }
  const keyBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt", "decrypt"]);
  _keys.set(envName, key);
  return key;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

export async function encryptSecret(plaintext: string, envName?: string): Promise<string> {
  const key = await getKey(envName);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plaintext)));
  const combined = new Uint8Array(iv.length + ciphertext.length);
  combined.set(iv, 0);
  combined.set(ciphertext, iv.length);
  return toBase64(combined);
}

export async function decryptSecret(stored: string, envName?: string): Promise<string> {
  const key = await getKey(envName);
  const combined = fromBase64(stored);
  const iv = combined.slice(0, 12);
  const ciphertext = combined.slice(12);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return new TextDecoder().decode(plainBuf);
}

/* ── Key rotation (Settings → Danger Zone) ───────────────────────────
   The same AES-256-GCM format with an explicitly given secret, so stored
   values can be re-encrypted from the current secret to a new one. */
async function keyFrom(secret: string): Promise<CryptoKey> {
  const keyBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** Decrypts with `oldSecret` and re-encrypts with `newSecret`. */
export async function reencryptSecret(stored: string, oldSecret: string, newSecret: string): Promise<string> {
  const [oldKey, newKey] = await Promise.all([keyFrom(oldSecret), keyFrom(newSecret)]);
  const combined = fromBase64(stored);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: combined.slice(0, 12) }, oldKey, combined.slice(12));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, newKey, plain));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv, 0);
  out.set(ct, iv.length);
  return toBase64(out);
}
