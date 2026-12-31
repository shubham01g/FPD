// Pure helpers for the Didit identity checks: no I/O, so didit.test.ts can
// run them without Supabase or Didit. Ported from Vital Clone's
// identity-verify/lib.ts (DIDIT-PLAYBOOK.md §6.1), minus the parts Final Pass
// Down doesn't use (business checks, the hidden face re-check schedule,
// legacy-contact invitations).

export const TIMESTAMP_SKEW_SECONDS = 300;

const DAY_MS = 86_400_000;

export async function hmacHex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time compare of two strings of the same alphabet. */
export function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Didit v3 signs the exact raw body (X-Signature, hex HMAC-SHA256) and sends
 * the send time (X-Timestamp, Unix seconds). Stale or forged deliveries fail.
 * Without the header, the body's own `timestamp` field is used, as in Didit's
 * console snippet. It is covered by the signature, so it can't be forged.
 * The caller must pass the body as received, before any JSON parsing.
 */
export async function verifyDiditSignature(
  secret: string,
  rawBody: string,
  signature: string | null | undefined,
  timestamp: string | null | undefined,
  nowSeconds = Date.now() / 1000,
): Promise<boolean> {
  const sig = (signature ?? "").trim().toLowerCase();
  const ts = Number(timestamp ? timestamp : bodyTimestamp(rawBody));
  if (!secret || !sig || !Number.isFinite(ts) || Math.abs(nowSeconds - ts) > TIMESTAMP_SKEW_SECONDS) return false;
  return sameHex(await hmacHex(secret, rawBody), sig);
}

function bodyTimestamp(rawBody: string): string {
  try {
    const t = (JSON.parse(rawBody) as { timestamp?: unknown })?.timestamp;
    return typeof t === "number" || typeof t === "string" ? String(t) : "";
  } catch {
    return "";
  }
}

export type DeleteWarning = "only_approved_id" | "session_in_progress";

export const DELETE_WARNING_TEXT: Record<DeleteWarning, string> = {
  only_approved_id:
    "This is the member's only approved ID check. Deleting it also erases the reference face at Didit: their next check will be a full ID check again, and face-only checks have nothing to compare with until then.",
  session_in_progress:
    "This check may still be in progress at Didit (started less than a day ago). Deleting it now cancels it for the member.",
};

/**
 * What an admin must confirm before a check is deleted for good. Deleting the
 * only approved ID check erases the reference face at Didit too.
 */
export function deleteWarnings(o: {
  row: { status: string; workflow: string; didit_status: string | null; didit_session_id: string | null; created_at: string };
  otherApprovedKyc: boolean;
  now?: number;
}): DeleteWarning[] {
  const out: DeleteWarning[] = [];
  const now = o.now ?? Date.now();
  const r = o.row;
  const countsAsId = r.workflow === "kyc" && r.didit_status === "Approved" && r.status !== "declined" && r.status !== "cleared";
  if (countsAsId && !o.otherApprovedKyc) out.push("only_approved_id");
  if (r.status === "pending" && r.didit_session_id && now - Date.parse(r.created_at) < DAY_MS) out.push("session_in_progress");
  return out;
}

/**
 * Documents that don't carry the holder's photo are never accepted: Health
 * Insurance Card, Tax card, Social Security Card, Firearm License. The Didit
 * workflow doesn't offer them; this refuses any that still arrive (the
 * workflow can be edited later). Unknown types pass.
 */
export function isRefusedDocument(docType: string | null | undefined): boolean {
  const t = String(docType ?? "").toLowerCase();
  if (!t) return false;
  return /health\s*insurance|\btax\b|social\s*security|firearm|weapons?\s*licen/.test(t);
}

/** Didit's status strings → ours. Anything not final is 'pending'. */
export function mapStatus(s: string | null | undefined): string {
  switch (s) {
    case "Approved": return "approved";
    case "Declined": return "declined";
    case "In Review": return "in_review";
    case "Abandoned": return "abandoned";
    case "Expired":
    case "Kyc Expired": return "expired";
    default: return "pending";
  }
}

export const FINAL_STATUSES = new Set(["approved", "declined", "in_review", "abandoned", "expired"]);

/** Lowercase, accents stripped, letters only, split into words of 2+ letters. */
export function nameTokens(name: string | null | undefined): string[] {
  return (name ?? "")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/['-]/g, "").replace(/[^a-z\s]/g, " ")
    .split(/\s+/).filter((t) => t.length >= 2);
}

/**
 * Do two names plausibly belong to the same person? Lenient on purpose
 * ("Sam Lee" vs "Samuel J. Lee"): any shared word of 2+ letters counts.
 */
export function namesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = nameTokens(a);
  const y = new Set(nameTokens(b));
  if (!x.length || !y.size) return false;
  return x.some((t) => y.has(t));
}

/** Accounts are for adults only (client 12-27). */
export const MIN_AGE = 18;

/** Under 18 on `now`? Unknown or unreadable dates are not called under age. */
export function isUnderAge(dateOfBirth: string | null | undefined, now = new Date()): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateOfBirth ?? "");
  if (!m) return false;
  const turns = `${Number(m[1]) + MIN_AGE}-${m[2]}-${m[3]}`;
  return turns > now.toISOString().slice(0, 10);
}

/** The same document on two accounts: clearly one person only when both
 *  records have the same date of birth and a matching name. */
export function samePerson(
  a: { fullName: string | null; dateOfBirth: string | null }, b: { fullName: string | null; dateOfBirth: string | null },
): boolean {
  return !!a.dateOfBirth && a.dateOfBirth === b.dateOfBirth && namesMatch(a.fullName, b.fullName);
}

function num(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** The fields we keep from a Didit decision. Never images, never the raw document number. */
export interface DecisionSummary {
  diditStatus: string;
  status: string;
  docType: string | null;
  docCountry: string | null;
  fullName: string | null;
  dateOfBirth: string | null;
  /** Normalised document number, for hashing by the caller. Never stored. */
  docNumber: string | null;
  livenessScore: number | null;
  faceMatchScore: number | null;
  warnings: Array<{ feature?: string; risk?: string; description?: string }>;
  /** Every liveness and face-match result present was Approved, and there was at least one. */
  faceResultsApproved: boolean;
}

export function summarizeDecision(decision: any): DecisionSummary {
  const ids: any[] = Array.isArray(decision?.id_verifications) ? decision.id_verifications : [];
  const lives: any[] = Array.isArray(decision?.liveness_checks) ? decision.liveness_checks : [];
  const faces: any[] = Array.isArray(decision?.face_matches) ? decision.face_matches : [];
  const id = ids[0] ?? {};
  const docNumber = String(id.document_number ?? "").replace(/[^0-9a-z]/gi, "").toUpperCase() || null;

  const warnings: DecisionSummary["warnings"] = [];
  for (const item of [...ids, ...lives, ...faces]) {
    for (const w of Array.isArray(item?.warnings) ? item.warnings : []) {
      warnings.push({ feature: w?.feature, risk: w?.risk, description: w?.short_description ?? w?.long_description });
    }
  }

  const faceItems = [...lives, ...faces];
  const fullName = (id.full_name || [id.first_name, id.last_name].filter(Boolean).join(" ")) || null;
  const dob = typeof id.date_of_birth === "string" && /^\d{4}-\d{2}-\d{2}/.test(id.date_of_birth)
    ? id.date_of_birth.slice(0, 10) : null;

  return {
    diditStatus: String(decision?.status ?? ""),
    status: mapStatus(decision?.status),
    docType: id.document_type ?? null,
    docCountry: id.issuing_state ?? id.nationality ?? null,
    fullName,
    dateOfBirth: dob,
    docNumber,
    livenessScore: num(lives[0]?.score),
    faceMatchScore: num(faces[0]?.score),
    warnings: warnings.slice(0, 30),
    faceResultsApproved: faceItems.length > 0 && faceItems.every((x) => x?.status === "Approved"),
  };
}

/**
 * The outcome of a claimant's ID check on a legacy claim. Anything unclear goes
 * to the claim's human reviewer rather than blocking a grieving family.
 */
export function claimIdentityOutcome(
  s: Pick<DecisionSummary, "status" | "docType" | "dateOfBirth" | "fullName">,
  o: { expectedName: string; holdersDocument: boolean; faceIncomplete?: boolean },
): { status: string; reviewReason: string | null } {
  if (s.status === "pending") return { status: "pending", reviewReason: null };
  if (isRefusedDocument(s.docType)) return { status: "declined", reviewReason: "document_not_accepted" };
  if (s.status !== "approved" && s.status !== "in_review") return { status: s.status, reviewReason: null };
  if (isUnderAge(s.dateOfBirth)) return { status: "declined", reviewReason: "under_18" };
  if (o.faceIncomplete) return { status: "in_review", reviewReason: "face_results_incomplete" };
  if (o.holdersDocument) return { status: "in_review", reviewReason: "document_of_account_holder" };
  if (!namesMatch(o.expectedName, s.fullName)) return { status: "in_review", reviewReason: "name_differs_from_claim" };
  return { status: s.status, reviewReason: null };
}

/** Review reasons, worded for admins and for the member's email. */
export const REVIEW_REASON_TEXT: Record<string, string> = {
  document_not_accepted: "This type of document isn't accepted. Please use a passport, driving licence or national ID card.",
  face_results_incomplete: "Didit approved the session but not every face result passed.",
  differs_from_id_on_file: "The name or date of birth differs from the ID already on file for this member.",
  under_18: "Final Pass Down is only for people aged 18 or older.",
  document_used_by_another: "The same document was already used by another Final Pass Down account.",
};

// ─── Emergency Recovery rules (pure) ──────────────────────────────────────

// contact_invite: a Legacy/Guardian Contact who accepted an invitation.
// onboarding: a new member after choosing a plan ("we put security first").
// periodic: the monthly face check on a random date (client 12-19, item 2).
export const PURPOSES = ["settings", "emergency_recovery", "contact_invite", "onboarding", "periodic"] as const;
export type IdentityPurpose = typeof PURPOSES[number];
export const isPurpose = (p: unknown): p is IdentityPurpose => PURPOSES.includes(p as IdentityPurpose);

export const RECOVERY_WINDOW_MAX_MINUTES = 48 * 60;

/** The admin's requested window, capped at 48h; anything unusable means the full 48h. */
export function recoveryWindowMinutes(requested: unknown): number {
  const m = Number(requested);
  return Number.isFinite(m) && m > 0 ? Math.min(Math.floor(m), RECOVERY_WINDOW_MAX_MINUTES) : RECOVERY_WINDOW_MAX_MINUTES;
}

export interface RecoveryGrant {
  bypass_granted?: boolean | null;
  bypass_granted_at?: string | null;
  bypass_expires_at?: string | null;
  bypass_identity_required?: boolean | null;
}

/** An admin granted Emergency Recovery and it is waiting for the member's identity check. */
export function grantAwaitsIdentity(s: RecoveryGrant | null | undefined): boolean {
  return !!s && s.bypass_granted === true && s.bypass_identity_required === true && !s.bypass_expires_at;
}

/**
 * Only a check started after the grant can open it: every grant needs its own
 * fresh check (owner decision 2026-12-09), so an older approval never counts.
 */
export function checkCountsForGrant(checkCreatedAt: string | null | undefined, grantedAt: string | null | undefined): boolean {
  const c = Date.parse(checkCreatedAt ?? ""), g = Date.parse(grantedAt ?? "");
  return Number.isFinite(c) && Number.isFinite(g) && c >= g;
}

/**
 * Which Didit workflow a new check uses (client 12-31): the first check scans
 * the ID (front and back) and the face. With an approved ID on file, every
 * later check, whatever it is for, only scans the face (biometric).
 */
export function chooseWorkflow(o: { kycOnFile: boolean; biometricConfigured: boolean }): "kyc" | "biometric" {
  return o.kycOnFile && o.biometricConfigured ? "biometric" : "kyc";
}

/**
 * Has this person proved who they are for an invitation sent at `sentAt`
 * (client 12-31)? Being verified already isn't enough: they scan their face
 * once more for a new invitation. Any check passed since it was sent counts,
 * so someone new who just did the full ID check isn't asked twice.
 */
export function checkCountsForInvite(o: { idVerifiedAt: string | null; lastVerifiedAt: string | null; sentAt: string | null }): boolean {
  if (!o.idVerifiedAt || !o.lastVerifiedAt) return false;
  const sent = Date.parse(o.sentAt ?? "");
  return !Number.isFinite(sent) || Date.parse(o.lastVerifiedAt) >= sent;
}

// ─── Monthly face check on a random date (client 12-19, item 2) ───────────
// "Once a month on a random date, never predictable (not always the 5th)."
// Each passed check draws the next date 20–40 days later, to the second, with
// a cryptographic random number; the date is kept server-side only
// (identity_schedule). When it comes due the member has a few days' grace,
// then the vault waits for the selfie.
export const PERIODIC_MIN_DAYS = 20;
export const PERIODIC_MAX_DAYS = 40;
export const PERIODIC_GRACE_DAYS = 3;

function secureRandom(): number {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return b[0] / 2 ** 32;
}

/** The next monthly check: a random moment 20–40 days after `from`. `rand` (0 ≤ x < 1) is for tests. */
export function nextCheckAt(from: Date, rand: () => number = secureRandom): Date {
  const span = (PERIODIC_MAX_DAYS - PERIODIC_MIN_DAYS) * DAY_MS;
  const r = Math.min(Math.max(rand(), 0), 1 - Number.EPSILON);
  return new Date(from.getTime() + PERIODIC_MIN_DAYS * DAY_MS + Math.floor(r * span));
}

/** Is the monthly check due, and from when does it block the vault? */
export function periodicState(nextCheck: string | null | undefined, now = Date.now()): { due: boolean; blocked: boolean; blockAt: string | null } {
  const at = Date.parse(nextCheck ?? "");
  if (!Number.isFinite(at) || at > now) return { due: false, blocked: false, blockAt: null };
  const blockAt = at + PERIODIC_GRACE_DAYS * DAY_MS;
  return { due: true, blocked: now >= blockAt, blockAt: new Date(blockAt).toISOString() };
}
