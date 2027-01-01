// Didit identity checks: everything that talks to Didit or the database.
// Pure rules live in didit.ts (unit-tested). Routes: routes/identity.ts
// (member), routes/diditWebhook.ts (Didit), routes/adminIdentity.ts (admin).
// DIDIT-PLAYBOOK.md describes the whole flow.
//
// Secrets: DIDIT_API_KEY, DIDIT_WEBHOOK_SECRET, DIDIT_KYC_WORKFLOW_ID,
// DIDIT_BIOMETRIC_WORKFLOW_ID, IDENTITY_HASH_PEPPER, DIDIT_ENFORCE.
import { adminClient } from "./supabaseAdmin.ts";
import { EMAIL_CONFIGURED, identityDecisionEmail, recoveryOpenEmail, sendEmail } from "./email.ts";
import { defaultOrigin } from "./origins.ts";
import {
  checkCountsForGrant,
  checkCountsForInvite,
  grantAwaitsIdentity,
  isRefusedDocument,
  isUnderAge,
  mapStatus,
  namesMatch,
  nextCheckAt,
  REVIEW_REASON_TEXT,
  samePerson,
  sha256Hex,
  summarizeDecision,
} from "./didit.ts";

export const DIDIT_BASE = "https://verification.didit.me/v3";
export const RECONCILE_AFTER_MS = 15_000;

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
export const diditConfig = () => ({
  apiKey: env("DIDIT_API_KEY"),
  webhookSecret: env("DIDIT_WEBHOOK_SECRET"),
  kycWorkflowId: env("DIDIT_KYC_WORKFLOW_ID"),
  biometricWorkflowId: env("DIDIT_BIOMETRIC_WORKFLOW_ID"),
  pepper: env("IDENTITY_HASH_PEPPER"),
});

/** DIDIT_ENFORCE=true makes Emergency Recovery grants wait for a passing check. Unset = old behaviour. */
export const identityEnforced = () => env("DIDIT_ENFORCE").toLowerCase() === "true";

export interface IdentityRow {
  id: string;
  user_id: string;
  purpose: string;
  workflow: string;
  vendor_data: string | null;
  didit_session_id: string | null;
  session_url: string | null;
  status: string;
  didit_status: string | null;
  doc_type: string | null;
  doc_country: string | null;
  full_name: string | null;
  date_of_birth: string | null;
  doc_number_hash: string | null;
  liveness_score: number | null;
  face_match_score: number | null;
  warnings: unknown;
  review_reason: string | null;
  consent_text: string | null;
  consented_at: string | null;
  override_by: string | null;
  override_note: string | null;
  override_at: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

/** A call to Didit's API with our key. */
export function diditFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("x-api-key", diditConfig().apiKey);
  if (init.body) headers.set("Content-Type", "application/json");
  return fetch(`${DIDIT_BASE}${path}`, { ...init, headers, signal: init.signal ?? AbortSignal.timeout(15_000) });
}

/** Didit's full decision for a session, or null if it can't be fetched. */
export async function fetchDecision(sessionId: string): Promise<any | null> {
  if (!diditConfig().apiKey) return null;
  try {
    const res = await diditFetch(`/session/${encodeURIComponent(sessionId)}/decision/`);
    if (!res.ok) { await res.body?.cancel(); console.warn(`didit decision ${res.status} for a session`); return null; }
    return await res.json();
  } catch (err) {
    console.warn("didit decision fetch failed:", err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * The member's approved ID check on file (the reference face for face-only
 * checks): newest KYC that Didit approved and that wasn't declined or cleared
 * by us. An ID Didit approved but we sent to review still counts.
 */
export async function kycOnFile(userId: string, exceptId?: string): Promise<IdentityRow | null> {
  let q = adminClient().from("identity_verifications").select("*")
    .eq("user_id", userId).eq("workflow", "kyc").eq("didit_status", "Approved")
    .not("status", "in", "(declined,cleared)")
    .order("decided_at", { ascending: false, nullsFirst: false }).limit(1);
  if (exceptId) q = q.neq("id", exceptId);
  const { data } = await q.maybeSingle();
  return (data as IdentityRow | null) ?? null;
}

// ─── An ID scanned inside a legacy claim (client 01-01) ───────────────────
// A claimant needs no sign-in, so that scan lives on the claim. It still
// counts later: the person is found by the address the contact was invited at,
// and the selfie is matched to that scan at Didit. The address only picks
// which face to compare with; the face match is the proof.

const CLAIM_VENDOR = "claim:";
/** What Didit was given for an ID scanned inside this claim. */
export const claimVendorData = (claimId: string) => `${CLAIM_VENDOR}${claimId}`;
export const normalEmail = (email: string | null | undefined) => (email ?? "").trim().toLowerCase();

export interface ClaimScan {
  id: string;
  claim_id: string;
  didit_session_id: string | null;
  doc_type: string | null;
  doc_country: string | null;
  full_name: string | null;
  date_of_birth: string | null;
  doc_number_hash: string | null;
  consent_text: string;
  consented_at: string;
  decided_at: string | null;
  created_at: string;
}

const claimScans = () => adminClient().from("legacy_claim_identity").select("*")
  .eq("workflow", "kyc").eq("status", "approved").eq("didit_status", "Approved")
  .order("decided_at", { ascending: false, nullsFirst: false });

/** The newest ID approved inside a claim for this address. Families share
 *  addresses, so the name must fit too, when we know it. */
export async function claimScanFor(email: string | null | undefined, name: string | null | undefined): Promise<ClaimScan | null> {
  const address = normalEmail(email);
  if (!address) return null;
  const { data, error } = await claimScans().eq("contact_email", address).limit(20);
  if (error) throw new Error(`claim ID lookup failed: ${error.message}`);
  return ((data ?? []) as ClaimScan[]).find((r) => !name || namesMatch(name, r.full_name)) ?? null;
}

/**
 * The ID a new check of this member or contact is matched to: their own, else
 * one they scanned inside a claim. Null = they scan their ID. A claim's scan
 * is not used once any check on this sign-in was decided: a selfie that didn't
 * match, or an ID our team cleared, needs the full ID check.
 */
export async function referenceFor(user: { id: string; email: string }, purpose: string): Promise<{ vendorData: string } | null> {
  const own = await kycOnFile(user.id);
  if (own) return { vendorData: own.vendor_data || user.id };
  if (!diditConfig().biometricWorkflowId) return null;

  const db = adminClient();
  const [decided, profile] = await Promise.all([
    db.from("identity_verifications").select("id").eq("user_id", user.id)
      .in("status", ["approved", "in_review", "declined", "cleared"]).limit(1),
    db.from("users").select("full_name").eq("id", user.id).maybeSingle(),
  ]);
  if (decided.error) throw new Error(`identity history lookup failed: ${decided.error.message}`);
  if (decided.data?.length) return null;
  const scan = await claimScanFor(user.email, profile.data?.full_name);
  if (!scan) return null;
  // The same document on another account: the full check decides, as before.
  if (scan.doc_number_hash && await documentTaken(user.id, scan.doc_number_hash, purpose, { fullName: scan.full_name, dateOfBirth: scan.date_of_birth })) return null;
  return { vendorData: claimVendorData(scan.claim_id) };
}

/**
 * A selfie matched to an ID scanned inside a claim passed: that ID becomes the
 * one on file for this sign-in. Call it BEFORE the selfie is marked approved.
 * False when the scan is gone (the claim was deleted meanwhile): the selfie
 * then proves nothing.
 */
export async function adoptClaimScan(row: Pick<IdentityRow, "user_id" | "workflow" | "vendor_data" | "purpose">): Promise<boolean> {
  if (row.workflow !== "biometric" || !row.vendor_data?.startsWith(CLAIM_VENDOR)) return true;
  if (await kycOnFile(row.user_id)) return true;
  const { data, error } = await claimScans().eq("claim_id", row.vendor_data.slice(CLAIM_VENDOR.length)).limit(1).maybeSingle();
  if (error) throw new Error(`claim ID lookup failed: ${error.message}`);
  const scan = data as ClaimScan | null;
  if (!scan) return false;
  const { error: insErr } = await adminClient().from("identity_verifications").insert({
    user_id: row.user_id, purpose: row.purpose, workflow: "kyc", vendor_data: row.vendor_data,
    didit_session_id: scan.didit_session_id, status: "approved", didit_status: "Approved",
    doc_type: scan.doc_type, doc_country: scan.doc_country, full_name: scan.full_name,
    date_of_birth: scan.date_of_birth, doc_number_hash: scan.doc_number_hash,
    consent_text: scan.consent_text, consented_at: scan.consented_at,
    decided_at: scan.decided_at, created_at: scan.created_at,
  });
  // The webhook and the page's own check can arrive together: one of them adds it.
  if (insErr?.code === "23505") return !!(await kycOnFile(row.user_id));
  if (insErr) throw new Error(`claim ID adoption failed: ${insErr.message}`);
  return true;
}

/** When the member's identity was last confirmed by an approved ID check (KYC, status approved). */
export async function identityVerifiedAt(userId: string): Promise<string | null> {
  const { data } = await adminClient().from("identity_verifications").select("decided_at")
    .eq("user_id", userId).eq("workflow", "kyc").eq("status", "approved")
    .order("decided_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
  return (data?.decided_at as string | undefined) ?? null;
}

/** When this person last passed any check: an ID check or a face check (the Security card's date). */
export async function lastVerifiedAt(userId: string): Promise<string | null> {
  const { data } = await adminClient().from("identity_verifications").select("decided_at")
    .eq("user_id", userId).eq("status", "approved").not("decided_at", "is", null)
    .order("decided_at", { ascending: false }).limit(1).maybeSingle();
  return (data?.decided_at as string | undefined) ?? null;
}

/** Has this person passed a check since an invitation was sent (`sentAt`)? */
export async function verifiedForInvite(userId: string, sentAt: string | null): Promise<boolean> {
  const [idVerifiedAt, lastAt] = await Promise.all([identityVerifiedAt(userId), lastVerifiedAt(userId)]);
  return checkCountsForInvite({ idVerifiedAt, lastVerifiedAt: lastAt, sentAt });
}

/**
 * The monthly face check schedule (client 12-19, item 2). identity_schedule
 * is server-only (RLS, no policies): the member never learns the date.
 */
export async function identitySchedule(userId: string): Promise<{ next_check_at: string; last_verified_at: string | null } | null> {
  const { data } = await adminClient().from("identity_schedule").select("next_check_at, last_verified_at").eq("user_id", userId).maybeSingle();
  return (data as { next_check_at: string; last_verified_at: string | null } | null) ?? null;
}

/** A check passed: remember when, and draw the next random check date. */
export async function recordVerified(userId: string, at = new Date()): Promise<{ next_check_at: string }> {
  const row = { user_id: userId, last_verified_at: at.toISOString(), next_check_at: nextCheckAt(at).toISOString(), updated_at: new Date().toISOString() };
  const { error } = await adminClient().from("identity_schedule").upsert(row, { onConflict: "user_id" });
  if (error) console.error("identity schedule update failed:", error.message);
  return row;
}

/** The same document, approved (or in review) under other Final Pass Down accounts. */
async function documentOnOtherAccounts(userId: string, docHash: string): Promise<{ full_name: string | null; date_of_birth: string | null }[]> {
  const { data, error } = await adminClient().from("identity_verifications").select("full_name, date_of_birth")
    .eq("doc_number_hash", docHash).neq("user_id", userId).in("status", ["approved", "in_review"]);
  if (error) throw new Error(`identity document lookup failed: ${error.message}`);
  return data ?? [];
}

/**
 * Is this document on another account in a way our team must look at? Someone
 * may have their own account and be invited at another address: for an
 * invitation, the same person (name and date of birth match) passes on their
 * own; anything else waits for our team (client 12-27).
 */
async function documentTaken(userId: string, docHash: string, purpose: string, me: { fullName: string | null; dateOfBirth: string | null }): Promise<boolean> {
  const others = await documentOnOtherAccounts(userId, docHash);
  const allMe = others.every((o) => samePerson(me, { fullName: o.full_name, dateOfBirth: o.date_of_birth }));
  return others.length > 0 && !(purpose === "contact_invite" && allMe);
}

/**
 * A finished ID check that scanning again can't change: it waits for our team,
 * or the ID shows someone under 18. Whatever it was started for, every screen
 * must show this instead of "Verify" (the client's loop, 12-27). Null when
 * there is none, or once an ID is approved.
 */
export async function settledCheck(userId: string): Promise<IdentityRow | null> {
  if (await identityVerifiedAt(userId)) return null;
  const { data } = await adminClient().from("identity_verifications").select("*")
    .eq("user_id", userId).eq("workflow", "kyc").in("status", ["in_review", "declined"])
    .order("created_at", { ascending: false }).limit(20);
  return ((data ?? []) as IdentityRow[]).find((r) =>
    r.status === "in_review" || (r.review_reason === "under_18" && isUnderAge(r.date_of_birth))) ?? null;
}

/**
 * For a contact invitation: a check that waits only because the same document
 * is on another account passes when every one of those accounts is clearly the
 * same person. The same rule as applyDecision, for checks made earlier or for
 * another purpose. Returns whether it was approved.
 */
export async function approveIfSamePerson(row: IdentityRow): Promise<boolean> {
  if (row.status !== "in_review" || row.review_reason !== "document_used_by_another" || row.workflow !== "kyc"
    || row.override_at || row.didit_status !== "Approved" || !row.doc_number_hash) return false;
  const others = await documentOnOtherAccounts(row.user_id, row.doc_number_hash);
  const me = { fullName: row.full_name, dateOfBirth: row.date_of_birth };
  if (!others.every((o) => samePerson(me, { fullName: o.full_name, dateOfBirth: o.date_of_birth }))) return false;
  const now = new Date().toISOString();
  const { data } = await adminClient().from("identity_verifications")
    .update({ status: "approved", review_reason: null, decided_at: now, updated_at: now })
    .eq("id", row.id).eq("status", "in_review").select("*").maybeSingle();
  if (!data) return false;
  await onApproved(data as IdentityRow);
  return true;
}

/**
 * Records Didit's decision on our row. Order matters: each rule only runs while
 * the outcome is still "approved" (playbook §6.4). Throws on a database error
 * so the webhook can ask Didit to retry.
 */
export async function applyDecision(row: IdentityRow, decision: any): Promise<IdentityRow | null> {
  if (row.override_at) return row;                                     // an admin decision stands
  if (row.status === "approved" || row.status === "declined" || row.status === "cleared") return row;

  const s = summarizeDecision(decision);
  let status = s.status;
  let reviewReason: string | null = null;
  const { pepper } = diditConfig();
  const docHash = row.workflow === "kyc" && s.docNumber && pepper ? await sha256Hex(`${pepper}:${s.docNumber}`) : null;

  if (status !== "pending" && row.workflow === "kyc" && isRefusedDocument(s.docType)) {
    status = "declined"; reviewReason = "document_not_accepted";
  }
  // 18 or older only, contacts included (client 12-27).
  if ((status === "approved" || status === "in_review") && row.workflow === "kyc" && isUnderAge(s.dateOfBirth)) {
    status = "declined"; reviewReason = "under_18";
  }
  if (status === "approved" && row.workflow === "biometric" && !s.faceResultsApproved) {
    status = "in_review"; reviewReason = "face_results_incomplete";
  }
  // Matched to an ID that no longer exists: they scan their ID next time.
  if (status === "approved" && !(await adoptClaimScan(row))) status = "declined";
  if (status === "approved" && row.workflow === "kyc") {
    const prior = await kycOnFile(row.user_id, row.id);
    if (prior) {
      const sameDob = !prior.date_of_birth || !s.dateOfBirth || prior.date_of_birth === s.dateOfBirth;
      if (!sameDob || !namesMatch(prior.full_name, s.fullName)) { status = "in_review"; reviewReason = "differs_from_id_on_file"; }
    }
  }
  if (status === "approved" && docHash && await documentTaken(row.user_id, docHash, row.purpose, { fullName: s.fullName, dateOfBirth: s.dateOfBirth })) {
    status = "in_review"; reviewReason = "document_used_by_another";
  }

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status,
    didit_status: s.diditStatus || row.didit_status,
    review_reason: reviewReason,
    liveness_score: s.livenessScore,
    face_match_score: s.faceMatchScore,
    warnings: s.warnings,
    updated_at: now,
  };
  if (row.workflow === "kyc") {
    Object.assign(patch, { doc_type: s.docType, doc_country: s.docCountry, full_name: s.fullName, date_of_birth: s.dateOfBirth, doc_number_hash: docHash });
  }
  if (status !== "pending") patch.decided_at = now;

  const { data, error } = await adminClient().from("identity_verifications").update(patch)
    .eq("id", row.id).select("*").maybeSingle();
  if (error) throw new Error(`identity update failed: ${error.message}`);
  const updated = (data as IdentityRow | null) ?? null;
  if (updated && status === "approved") await onApproved(updated);
  return updated;
}

/** What an approval unlocks. Every passed check moves the monthly check to a
 *  new random date; Emergency Recovery opens its window; any approved check of
 *  someone with an approved ID verifies the contact invitations they accepted. */
export async function onApproved(row: IdentityRow): Promise<void> {
  await recordVerified(row.user_id);
  if (row.purpose === "emergency_recovery") await openRecoveryWindow(row);
  const { markContactsVerified } = await import("./contactInvites.ts");
  await markContactsVerified(row.user_id);
}

/**
 * Opens the member's pending Emergency Recovery grant: the window starts now
 * (the approval), not when the admin granted it. Only a check started after
 * the grant counts. Returns whether a window was opened.
 */
export async function openRecoveryWindow(row: Pick<IdentityRow, "id" | "user_id" | "created_at">): Promise<boolean> {
  const db = adminClient();
  const { data: state } = await db.from("disaster_recovery_state").select("*").eq("user_id", row.user_id).maybeSingle();
  if (!grantAwaitsIdentity(state) || !checkCountsForGrant(row.created_at, state.bypass_granted_at)) return false;

  const now = new Date();
  const minutes = Number(state.bypass_window_minutes) > 0 ? Number(state.bypass_window_minutes) : 48 * 60;
  const expiresAt = new Date(now.getTime() + minutes * 60_000).toISOString();
  const { data: opened, error } = await db.from("disaster_recovery_state").update({
    bypass_expires_at: expiresAt,
    bypass_verified_at: now.toISOString(),
    bypass_verification_id: row.id,
    updated_at: now.toISOString(),
  }).eq("user_id", row.user_id).is("bypass_expires_at", null).eq("bypass_granted", true).select("user_id").maybeSingle();
  if (error) throw new Error(`recovery window update failed: ${error.message}`);
  if (!opened) return false;                                           // someone else opened or revoked it meanwhile
  await notifyMember(row.user_id, (name) => recoveryOpenEmail({
    name, until: new Date(expiresAt).toUTCString(), link: `${defaultOrigin()}/dashboard?page=disaster-recovery`,
  }));
  return true;
}

/** Missed-webhook backstop: a check still pending well after it started is asked of Didit directly. */
export async function reconcile(row: IdentityRow): Promise<IdentityRow> {
  if (row.status !== "pending" || !row.didit_session_id || !diditConfig().apiKey) return row;
  if (Date.now() - Date.parse(row.created_at) < RECONCILE_AFTER_MS) return row;
  const decision = await fetchDecision(row.didit_session_id);
  if (!decision) return row;
  if (mapStatus(decision.status) !== "pending") {
    return (await applyDecision(row, decision).catch((err) => { console.error("reconcile:", err); return null; })) ?? row;
  }
  if (decision.status && decision.status !== row.didit_status) {
    await adminClient().from("identity_verifications").update({ didit_status: decision.status, updated_at: new Date().toISOString() }).eq("id", row.id);
    return { ...row, didit_status: decision.status };
  }
  return row;
}

/**
 * Mirrors an admin's decision on the Didit session, so the Didit console
 * doesn't keep showing "In Review". Best effort (needs Sessions: Write). The
 * status.updated webhook this fires is ignored because override_at is set.
 */
export async function syncDiditStatus(row: IdentityRow, decision: "approved" | "declined", note: string): Promise<boolean> {
  if (!row.didit_session_id || !diditConfig().apiKey) return false;
  try {
    const res = await diditFetch(`/session/${encodeURIComponent(row.didit_session_id)}/update-status/`, {
      method: "PATCH",
      body: JSON.stringify({ new_status: decision === "approved" ? "Approved" : "Declined", comment: `Final Pass Down admin review: ${note}`.slice(0, 500) }),
    });
    await res.body?.cancel();
    if (!res.ok) { console.warn(`didit update-status ${res.status}`); return false; }
    await adminClient().from("identity_verifications").update({ didit_status: decision === "approved" ? "Approved" : "Declined" }).eq("id", row.id);
    return true;
  } catch (err) {
    console.warn("didit update-status failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

/** Erases one session at Didit (images, face data). 2xx or 404 both mean gone. */
export async function eraseDiditSession(sessionId: string): Promise<boolean> {
  if (!diditConfig().apiKey) return false;
  try {
    const res = await diditFetch(`/session/${encodeURIComponent(sessionId)}/delete/`, {
      method: "DELETE",
      body: JSON.stringify({ deletion_instruction: "privacy_erasure" }),
    });
    await res.body?.cancel();
    return res.ok || res.status === 404;
  } catch (err) {
    console.warn("didit delete failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * Account deletion: erase every Didit session of the member while we still
 * know the ids (the rows cascade away with the account). Best effort, never
 * blocks the deletion; failures are logged for manual clean-up in Didit.
 */
export async function eraseIdentityData(userId: string): Promise<{ erased: number; failed: number }> {
  const db = adminClient();
  const { data } = await db.from("identity_verifications").select("didit_session_id").eq("user_id", userId).not("didit_session_id", "is", null);
  let erased = 0, failed = 0;
  for (const r of data ?? []) {
    if (await eraseDiditSession(r.didit_session_id as string)) {
      erased++;
      await db.from("didit_events").delete().eq("session_id", r.didit_session_id);
    } else failed++;
  }
  if (failed) console.error(`identity: ${failed} Didit session(s) not erased for a deleted account; delete them in the Didit console`);
  return { erased, failed };
}

/** Emails the member. Returns whether it really went out. */
async function notifyMember(userId: string, email: (name: string) => ReturnType<typeof recoveryOpenEmail>): Promise<boolean> {
  if (!EMAIL_CONFIGURED) return false;
  const { data: u } = await adminClient().from("users").select("email, full_name").eq("id", userId).maybeSingle();
  if (!u?.email) return false;
  try {
    await sendEmail({
      to: u.email,
      ...email(u.full_name ?? ""),
    });
    return true;
  } catch (err) {
    console.error("identity: email failed", err);
    return false;
  }
}

/** Tells the member an admin decided their check. Every "in review" screen promises this email. */
export function notifyIdentityDecision(row: IdentityRow, decision: "approved" | "declined"): Promise<boolean> {
  const forWhat = row.purpose === "emergency_recovery" ? "for Emergency Recovery"
    : row.purpose === "contact_invite" ? "for your contact invitation"
    : row.purpose === "periodic" ? "for your monthly security check" : "on your account";
  const detail = decision === "approved"
    ? (row.purpose === "emergency_recovery" ? "Your Emergency Recovery window opens from now; Disaster Protection shows how long it lasts."
      // Since 12-19 a contact accepts after the check, so there's one more step.
      : row.purpose === "contact_invite" ? "One step left: if you haven't accepted the invitation yet, open the link in your latest invitation email again and press \"Yes, I accept\"."
      : "You don't need to do anything else.")
    : (row.review_reason === "document_not_accepted" ? REVIEW_REASON_TEXT.document_not_accepted : "You can try again with a valid passport, driving licence or national ID card, or reply to this email if you think this is a mistake.");
  const link = row.purpose === "contact_invite" ? `${defaultOrigin()}/access`
    : `${defaultOrigin()}/dashboard?page=${row.purpose === "emergency_recovery" ? "disaster-recovery" : "account-settings"}`;
  return notifyMember(row.user_id, (name) => identityDecisionEmail({ decision, name, forWhat, detail, link }));
}
