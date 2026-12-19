// Shared pieces of legacy claims, used by the admin routes (routes/legacy.ts),
// the claim portal (routes/public.ts) and "Shared with me"
// (routes/contactAccess.ts, a Legacy Contact starting a claim: client 12-19,
// item 15).
import { adminClient } from "./supabaseAdmin.ts";
import { removeAllConnections } from "./plaidItems.ts";

type DB = ReturnType<typeof adminClient>;

export const CLAIM_DOC_TYPES = ["death_certificate", "claimant_id", "will", "power_of_attorney", "obituary", "hospital_records", "other"] as const;
export type ClaimDocType = typeof CLAIM_DOC_TYPES[number];
export const isClaimDocType = (t: unknown): t is ClaimDocType => CLAIM_DOC_TYPES.includes(t as ClaimDocType);
export const CLAIM_MAX_FILE_BYTES = 15 * 1024 * 1024;
export const CLAIM_LINK_VALID_DAYS = 30;

export function newClaimToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function claimLinkExpiry(from = new Date()): string {
  const d = new Date(from);
  d.setDate(d.getDate() + CLAIM_LINK_VALID_DAYS);
  return d.toISOString();
}

/** Next CLM-<year>-NNNN reference: one above the highest in use. Counting rows
 *  would repeat a reference (they are unique) once any claim was deleted. */
export async function nextClaimRef(db: DB): Promise<string> {
  const prefix = `CLM-${new Date().getFullYear()}-`;
  const { data } = await db.from("legacy_claims").select("claim_ref").like("claim_ref", `${prefix}%`);
  const highest = (data ?? []).reduce((m, r) => Math.max(m, Number(String(r.claim_ref).slice(prefix.length)) || 0), 0);
  return prefix + String(highest + 1).padStart(4, "0");
}

/** Did the owner ask for a secret word or question this claimant hasn't answered yet? */
export async function securityPending(db: DB, claim: { contact_id: string | null; secret_verified_at: string | null }): Promise<boolean> {
  if (!claim.contact_id || claim.secret_verified_at) return false;
  const { data } = await db.from("contact_secrets").select("methods, word_hash, answer_hash").eq("contact_id", claim.contact_id).maybeSingle();
  return Boolean((data?.word_hash && data.methods?.includes("security_word")) || (data?.answer_hash && data.methods?.includes("security_qa")));
}

/** The kept file extension: short and alphanumeric, else "bin". */
export function claimFileExt(name: string): string {
  const raw = name.includes(".") ? (name.split(".").pop() ?? "").toLowerCase() : "";
  return /^[a-z0-9]{1,5}$/.test(raw) ? raw : "bin";
}

/** Stores one document on a claim (one per type: a new one replaces the old). Returns an error message or null. */
export async function storeClaimDocument(db: DB, claimId: string, type: ClaimDocType, file: File): Promise<string | null> {
  const path = `${claimId}/${type}-${Date.now()}.${claimFileExt(file.name)}`;
  const { error: upErr } = await db.storage.from("legacy-claims").upload(path, file, { contentType: file.type || undefined });
  if (upErr) return `Could not store ${file.name}: ${upErr.message}`;
  const { error: docErr } = await db.from("legacy_claim_documents").upsert(
    { claim_id: claimId, doc_type: type, file_path: path, file_name: file.name, uploaded_at: new Date().toISOString() },
    { onConflict: "claim_id,doc_type" },
  );
  return docErr ? docErr.message : null;
}

/**
 * Freezes the account of someone confirmed deceased. Bank connections (Plaid)
 * end now; the saved snapshot stays for the executors (owner decision
 * 2026-12-08). Returns an error message or null. Does nothing to an account
 * already marked deceased.
 */
export async function markOwnerDeceased(db: DB, userId: string, dateOfDeath: string | null): Promise<string | null> {
  const { data: u } = await db.from("users").select("deceased_at").eq("id", userId).maybeSingle();
  if (u?.deceased_at) return null;
  const { error } = await db.from("users")
    .update({ deceased_at: new Date().toISOString(), ...(dateOfDeath ? { date_of_death: dateOfDeath } : {}) })
    .eq("id", userId);
  if (error) return error.message;
  // Never blocks: a removal Plaid didn't accept is retried by the hourly job.
  await removeAllConnections(userId, "deceased");
  return null;
}

/** A claim that is still open (not decided) for this owner. */
export async function openClaimFor(db: DB, ownerId: string) {
  const { data } = await db.from("legacy_claims").select("id, token, status, contact_id, opened_by, created_at")
    .eq("owner_user_id", ownerId).in("status", ["link_sent", "pending_review", "awaiting_docs"])
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data as { id: string; token: string; status: string; contact_id: string | null; opened_by: string; created_at: string } | null;
}
