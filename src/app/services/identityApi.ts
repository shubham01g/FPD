/**
 * Didit identity checks (ID + face) — supabase/functions/server/routes/identity.ts.
 *
 * The browser starts a check, is sent to Didit's hosted page, and comes back
 * to /verify/return. Didit's webhook decides the outcome on the server; this
 * page only polls our own /status. No images or document numbers ever reach
 * the browser.
 */
import { supabase } from "./supabase";
import { SERVER_BASE } from "./serverBase";
import { adminApi } from "./adminApi";

/** "periodic": the monthly face check on a random date (client 12-19, item 2). */
export type IdentityPurpose = "settings" | "emergency_recovery" | "contact_invite" | "onboarding" | "periodic";
export type IdentityRowStatus = "pending" | "approved" | "declined" | "in_review" | "abandoned" | "expired" | "cleared";

/** The exact wording a member agrees to. Stored with each check. It names
 *  only the documents the Didit workflow accepts. */
export const IDENTITY_CONSENT_TEXT =
  "Final Pass Down uses Didit, an identity verification provider, to check a government ID (passport, driving licence or national ID card) and a short live selfie, to confirm that I am a real person and that I match my ID. Didit processes my ID images and face data on Final Pass Down's behalf. Final Pass Down keeps only the result — my name, date of birth, document type and country, and a one-way fingerprint of the document number — never the images. Later face checks compare a new selfie with the face from my verified check. Didit keeps the check while my account needs it, and it is erased when my account is deleted. I agree to this identity check and to the processing of my biometric data for it.";

export const ACCEPTED_DOCUMENTS = "a passport, driving licence or national ID card";

export interface IdentityLatest {
  id: string;
  purpose: IdentityPurpose;
  workflow: "kyc" | "biometric" | "reuse";
  status: IdentityRowStatus;
  reviewReason: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface IdentityStatus {
  enforced: boolean;
  satisfied: boolean;
  identityVerifiedAt: string | null;
  idOnFile: boolean;
  pendingGrant: boolean;
  latest: IdentityLatest | null;
  /** The newest passed check of any kind (ID or monthly face check). */
  lastVerifiedAt?: string | null;
  /** The monthly face check is due now (the date itself is never sent). */
  periodicDue?: boolean;
}

export type StartResult =
  | { satisfied: true }
  | { satisfied?: false; url: string; verificationId: string; workflow: "kyc" | "biometric" };

export class IdentityApiError extends Error {
  constructor(message: string, public code?: string, public status?: number) { super(message); }
}

async function call<T>(path: string, body: unknown): Promise<T> {
  if (!SERVER_BASE) throw new IdentityApiError("No Supabase project connected (VITE_SUPABASE_URL is not set)");
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new IdentityApiError("Your session has expired. Sign in again.", "signed_out");
  const res = await fetch(`${SERVER_BASE}/account/identity${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body ?? {}),
  });
  const json = await res.json().catch(() => null) as (T & { error?: string; code?: string }) | null;
  if (!res.ok || !json) {
    throw new IdentityApiError(json?.error ?? `Identity checks aren't available right now (status ${res.status}).`, json?.code, res.status);
  }
  return json;
}

export function startIdentityCheck(purpose: IdentityPurpose): Promise<StartResult> {
  return call<StartResult>("/session", { purpose, consentText: IDENTITY_CONSENT_TEXT });
}

export function getIdentityStatus(opts: { purpose?: IdentityPurpose; verificationId?: string } = {}): Promise<IdentityStatus> {
  return call<IdentityStatus>("/status", opts);
}

const FINAL = new Set<IdentityRowStatus>(["approved", "declined", "in_review", "abandoned", "expired", "cleared"]);

/** Polls /status until the check is decided (or met), the time runs out, or `signal` aborts. */
export async function waitForDecision(
  opts: { purpose?: IdentityPurpose; verificationId?: string },
  { maxMs = 120_000, signal }: { maxMs?: number; signal?: AbortSignal } = {},
): Promise<IdentityStatus | null> {
  const until = Date.now() + maxMs;
  let delay = 2000;
  let last: IdentityStatus | null = null;
  while (Date.now() < until && !signal?.aborted) {
    try {
      last = await getIdentityStatus(opts);
      if ((last.latest && FINAL.has(last.latest.status)) || (!opts.verificationId && last.satisfied)) return last;
    } catch (e) {
      if (e instanceof IdentityApiError && e.code === "signed_out") throw e;
    }
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(delay + 1000, 5000);
  }
  return last;
}

/* Where to go back to after Didit's page. Same-site paths only, kept 6 hours. */
const RETURN_KEY = "fpd.identity.return";
export interface IdentityReturn { path: string; purpose: IdentityPurpose; verificationId: string; savedAt: number }

export function rememberReturn(r: Omit<IdentityReturn, "savedAt">) {
  if (!r.path.startsWith("/") || r.path.startsWith("//")) return;
  try { localStorage.setItem(RETURN_KEY, JSON.stringify({ ...r, savedAt: Date.now() })); } catch { /* storage blocked */ }
}

export function takeReturn(): IdentityReturn | null {
  try {
    const raw = localStorage.getItem(RETURN_KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as IdentityReturn;
    if (Date.now() - r.savedAt > 6 * 60 * 60 * 1000 || !r.path?.startsWith("/") || r.path.startsWith("//")) {
      localStorage.removeItem(RETURN_KEY);
      return null;
    }
    return r;
  } catch { return null; }
}

export function clearReturn() {
  try { localStorage.removeItem(RETURN_KEY); } catch { /* storage blocked */ }
}

/** Plain-language text for a review reason (member-facing). */
export function reviewReasonText(reason: string | null | undefined): string | null {
  switch (reason) {
    case "document_not_accepted": return `This type of document isn't accepted. Please use ${ACCEPTED_DOCUMENTS}.`;
    case "differs_from_id_on_file": return "The details didn't match the ID already on your account, so a member of our team will look at it.";
    case "document_used_by_another": return "This document is already linked to another account, so a member of our team will look at it.";
    case "under_18": return "Final Pass Down is only for people aged 18 or older.";
    case "face_results_incomplete": return "The face check didn't fully pass, so a member of our team will look at it.";
    default: return null;
  }
}

/* ── admin ─────────────────────────────────────────────────────────── */

export interface AdminIdentityRow {
  id: string;
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  purpose: IdentityPurpose;
  workflow: "kyc" | "biometric" | "reuse";
  status: IdentityRowStatus;
  didit_status: string | null;
  review_reason: string | null;
  didit_session_id: string | null;
  doc_type: string | null;
  doc_country: string | null;
  full_name: string | null;
  liveness_score: number | null;
  face_match_score: number | null;
  warnings: Array<{ feature?: string; risk?: string; description?: string }> | null;
  override_note: string | null;
  override_at: string | null;
  decided_at: string | null;
  created_at: string;
}

/** What an admin types to confirm "Clear all" (routes/adminIdentity.ts checks it too). */
export const CLEAR_ALL_PHRASE = "DELETE ALL";

export const adminIdentity = {
  list: (q: { status?: string; userId?: string } = {}) => {
    const p = new URLSearchParams();
    if (q.status && q.status !== "all") p.set("status", q.status);
    if (q.userId) p.set("userId", q.userId);
    const qs = p.toString();
    return adminApi.get<{ rows: AdminIdentityRow[]; counts: { in_review: number } }>(`/identity${qs ? `?${qs}` : ""}`);
  },
  override: (id: string, decision: "approved" | "declined", note: string) =>
    adminApi.post<{ ok: true; diditSynced: boolean; emailed: boolean }>(`/identity/${encodeURIComponent(id)}/override`, { decision, note }),
  remove: (id: string, note: string, confirm = false) =>
    adminApi.del<{ ok: true; diditErased: boolean }>(`/identity/${encodeURIComponent(id)}?note=${encodeURIComponent(note)}${confirm ? "&confirm=1" : ""}`),
  /** Super admins: erase every check at Didit and here, up to 150 per call (`remaining` says how many are left). */
  removeAll: (note: string, typed: string) =>
    adminApi.del<{ ok: true; deleted: number; diditErased: number; failed: number; remaining: number }>(`/identity/all?note=${encodeURIComponent(note)}&confirm=${encodeURIComponent(typed)}`),
  clear: (userId: string, note: string) =>
    adminApi.post<{ ok: true; clearedChecks: number }>(`/identity/clear/${encodeURIComponent(userId)}`, { note }),
  health: () => adminApi.get<{ status: "operational" | "degraded" | "outage" | "unconfigured"; detail: string; missing: string[]; enforced: boolean; latency: number | null }>("/settings/didit-status"),
  analytics: (days = 30) => adminApi.get<IdentityAnalytics>(`/identity/analytics?days=${days}`),
  settings: () => adminApi.get<IdentitySettings>("/identity/settings"),
  saveSettings: (patch: { contactsRequired?: boolean; membersRequired?: boolean }) =>
    adminApi.put<IdentitySettings & { ok: true }>("/identity/settings", patch),
};

export interface IdentityAnalytics {
  days: number;
  totals: {
    started: number; approved: number; declined: number; inReview: number; pending: number; unfinished: number; cleared: number;
    approvalRate: number | null; medianDecisionSeconds: number | null; manualDecisions: number;
    allTime: number; approvedAllTime: number; diditSessions: number;
  };
  byPurpose: { key: string; count: number }[];
  byWorkflow: { key: string; count: number }[];
  byDocument: { key: string; count: number }[];
  byCountry: { key: string; count: number }[];
  perDay: { date: string; started: number; approved: number; declined: number }[];
  contacts: { sent: number; accepted: number; declined: number; verified: number; expired: number; waitingForId: number };
}

export interface IdentitySettings {
  contactsRequired: boolean;
  membersRequired: boolean;
  membersSince: string | null;
  didit?: { ready: boolean; apiKey: boolean; kycWorkflow: boolean; biometricWorkflow: boolean; webhookSecret: boolean; enforceRecovery: boolean };
}
