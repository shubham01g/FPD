// The Didit ID check inside a legacy claim (client 12-30, item 1). The
// claimant has no account: the secret claim link is their credential, so the
// check belongs to the claim (table legacy_claim_identity), not to a user.
//
// Outcome rules are pure and tested (didit.ts claimIdentityOutcome). A check
// "in review" lets the claimant submit: a person reviews every claim anyway,
// and sees why the check wasn't a clean pass (Admin → Legacy Claims).
import { adminClient } from "./supabaseAdmin.ts";
import { claimIdentityOutcome, mapStatus, sha256Hex, summarizeDecision } from "./didit.ts";
import { diditConfig, diditFetch, eraseDiditSession, fetchDecision, RECONCILE_AFTER_MS } from "./identity.ts";

export interface ClaimIdentityRow {
  id: string;
  claim_id: string;
  didit_session_id: string | null;
  status: string;
  didit_status: string | null;
  review_reason: string | null;
  doc_type: string | null;
  doc_country: string | null;
  full_name: string | null;
  created_at: string;
  updated_at: string;
  decided_at: string | null;
}

const LIMIT_PER_HOUR = 5;
const LIMIT_PER_DAY = 12;
const UNAVAILABLE = "The identity check service is temporarily unavailable. Please try again in a few minutes.";

/** Good enough to submit the claim: passed, or waiting for the claim reviewer. */
export const claimIdentityDone = (row: Pick<ClaimIdentityRow, "status"> | null) =>
  row?.status === "approved" || row?.status === "in_review";

/** What the claim page may know. Never the name or date of birth on the ID. */
export const publicClaimIdentity = (row: ClaimIdentityRow | null) =>
  row ? { status: row.status, reviewReason: row.review_reason, done: claimIdentityDone(row) } : { status: "none", reviewReason: null, done: false };

/** The check that counts for this claim: a pass, else one in review, else the newest. */
export async function claimIdentity(claimId: string): Promise<ClaimIdentityRow | null> {
  const { data, error } = await adminClient().from("legacy_claim_identity").select("*")
    .eq("claim_id", claimId).order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(`claim identity lookup failed: ${error.message}`);
  const rows = (data ?? []) as ClaimIdentityRow[];
  const best = rows.find((r) => r.status === "approved") ?? rows.find((r) => r.status === "in_review") ?? rows[0] ?? null;
  return best ? await reconcileClaimCheck(best) : null;
}

/** Missed-webhook backstop: ask Didit directly about a check that is still
    pending. The claim page asks us every few seconds, so at most one of those
    calls per RECONCILE_AFTER_MS goes on to Didit. */
async function reconcileClaimCheck(row: ClaimIdentityRow): Promise<ClaimIdentityRow> {
  if (row.status !== "pending" || !row.didit_session_id || Date.now() - Date.parse(row.updated_at) < RECONCILE_AFTER_MS) return row;
  const { data: turn } = await adminClient().from("legacy_claim_identity").update({ updated_at: new Date().toISOString() })
    .eq("id", row.id).eq("status", "pending").eq("updated_at", row.updated_at).select("id").maybeSingle();
  if (!turn) return row;
  const decision = await fetchDecision(row.didit_session_id);
  if (!decision || mapStatus(decision.status) === "pending") return row;
  return (await applyClaimDecision(row, decision).catch((err) => { console.error("claim identity reconcile:", err); return null; })) ?? row;
}

/** The name the claim is for: as the account holder wrote it, else as on the claim. */
async function expectedName(claim: { contact_id: string | null; claimant_name: string }): Promise<string> {
  if (!claim.contact_id) return claim.claimant_name;
  const { data } = await adminClient().from("contacts").select("full_name").eq("id", claim.contact_id).maybeSingle();
  return (data?.full_name as string | undefined) || claim.claimant_name;
}

/** Records Didit's decision. Throws on a database error so the webhook can ask Didit to retry. */
// deno-lint-ignore no-explicit-any
export async function applyClaimDecision(row: ClaimIdentityRow, decision: any): Promise<ClaimIdentityRow> {
  const s = summarizeDecision(decision);
  if (row.status === "approved" || row.status === "declined") return row;
  // A check Didit itself held for review can still be settled in its console.
  if (row.status === "in_review" && s.diditStatus === row.didit_status) return row;
  // Abandoned or expired: the claimant may still go back to Didit and finish it.
  const db = adminClient();
  const { data: claim, error: claimErr } = await db.from("legacy_claims")
    .select("id, owner_user_id, contact_id, claimant_name").eq("id", row.claim_id).maybeSingle();
  if (claimErr) throw new Error(`claim lookup failed: ${claimErr.message}`);
  if (!claim) return row;

  const { pepper } = diditConfig();
  const docHash = s.docNumber && pepper ? await sha256Hex(`${pepper}:${s.docNumber}`) : null;
  let holdersDocument = false;
  if (docHash) {
    const { data, error } = await db.from("identity_verifications").select("id")
      .eq("user_id", claim.owner_user_id).eq("doc_number_hash", docHash).limit(1);
    if (error) throw new Error(`claim document lookup failed: ${error.message}`);
    holdersDocument = Boolean(data?.length);
  }
  const { status, reviewReason } = claimIdentityOutcome(s, { expectedName: await expectedName(claim), holdersDocument });

  const now = new Date().toISOString();
  const { data: updated, error } = await db.from("legacy_claim_identity").update({
    status, review_reason: reviewReason, didit_status: s.diditStatus || row.didit_status,
    doc_type: s.docType, doc_country: s.docCountry, full_name: s.fullName, date_of_birth: s.dateOfBirth, doc_number_hash: docHash,
    liveness_score: s.livenessScore, face_match_score: s.faceMatchScore, warnings: s.warnings,
    updated_at: now, ...(status !== "pending" ? { decided_at: now } : {}),
    // The webhook and the page's own check can arrive together: only one writes.
  }).eq("id", row.id).eq("status", row.status).select("*").maybeSingle();
  if (error) throw new Error(`claim identity update failed: ${error.message}`);
  if (!updated) {
    const { data: current } = await db.from("legacy_claim_identity").select("*").eq("id", row.id).maybeSingle();
    return (current as ClaimIdentityRow | null) ?? row;
  }

  const event = ({
    approved: "Claimant's ID and selfie confirmed by Didit",
    in_review: "Claimant's ID check needs a look by the claim reviewer (Didit)",
    declined: "Claimant's ID check was not approved (Didit)",
  } as Record<string, string>)[status];
  if (event) {
    await db.from("legacy_claim_events").insert({
      claim_id: row.claim_id, actor: "System", type: status === "approved" ? "system" : "warn", event,
    });
  }
  return updated as ClaimIdentityRow;
}

export type StartClaimCheck =
  | { ok: true; satisfied: true }
  | { ok: true; satisfied: false; url: string }
  | { ok: false; error: string; status: 400 | 409 | 429 | 500 | 502 | 503 };

/** Opens a Didit session for the claimant, or says it isn't needed. */
export async function startClaimIdentity(claimId: string, consent: string, site: string): Promise<StartClaimCheck> {
  const current = await claimIdentity(claimId);
  if (claimIdentityDone(current)) return { ok: true, satisfied: true };

  const consentText = consent.trim().slice(0, 4000);
  if (!consentText) return { ok: false, error: "Please agree to the identity check first.", status: 400 };
  const cfg = diditConfig();
  if (!cfg.apiKey || !cfg.kycWorkflowId) return { ok: false, error: UNAVAILABLE, status: 503 };

  const db = adminClient();
  const since = (ms: number) => db.from("legacy_claim_identity").select("id", { count: "exact", head: true })
    .eq("claim_id", claimId).gte("created_at", new Date(Date.now() - ms).toISOString());
  const [{ count: hour }, { count: day }] = await Promise.all([since(3_600_000), since(86_400_000)]);
  if ((hour ?? 0) >= LIMIT_PER_HOUR || (day ?? 0) >= LIMIT_PER_DAY) {
    return { ok: false, error: "Too many identity checks started. Please wait an hour and try again.", status: 429 };
  }

  const now = new Date().toISOString();
  const { data: row, error: insErr } = await db.from("legacy_claim_identity")
    .insert({ claim_id: claimId, consent_text: consentText, consented_at: now }).select("id").single();
  if (insErr || !row) {
    console.error("claim identity insert failed:", insErr?.message);
    return { ok: false, error: "Couldn't start the identity check. Please try again.", status: 500 };
  }
  const drop = () => db.from("legacy_claim_identity").delete().eq("id", row.id);

  let session: { session_id?: string; url?: string; status?: string } = {};
  try {
    const res = await diditFetch("/session/", {
      method: "POST",
      body: JSON.stringify({
        workflow_id: cfg.kycWorkflowId,
        vendor_data: `claim:${claimId}`,
        // No claim token here: Didit must never hold the secret link.
        callback: `${site}/verify/return?claim=1`,
        metadata: { purpose: "legacy_claim", verificationId: row.id },
      }),
    });
    if (!res.ok) {
      console.error(`claim identity: Didit session create ${res.status}`, (await res.text().catch(() => "")).slice(0, 300));
      await drop();
      return { ok: false, error: UNAVAILABLE, status: 502 };
    }
    session = await res.json();
  } catch (err) {
    console.error("claim identity: Didit unreachable", err instanceof Error ? err.message : err);
    await drop();
    return { ok: false, error: UNAVAILABLE, status: 502 };
  }
  const sessionId = String(session.session_id ?? ""), url = String(session.url ?? "");
  if (!sessionId || !url) { await drop(); return { ok: false, error: UNAVAILABLE, status: 502 }; }

  // Didit hands back an unfinished session for the same person instead of a
  // new one. Keep the row that already has it.
  const { data: existing } = await db.from("legacy_claim_identity").select("id").eq("didit_session_id", sessionId).maybeSingle();
  if (existing) {
    await drop();
    const { error } = await db.from("legacy_claim_identity")
      .update({ status: "pending", consent_text: consentText, consented_at: now, created_at: now, updated_at: now }).eq("id", existing.id);
    if (error) return { ok: false, error: "Couldn't start the identity check. Please try again.", status: 500 };
    return { ok: true, satisfied: false, url };
  }
  const { error } = await db.from("legacy_claim_identity")
    .update({ didit_session_id: sessionId, didit_status: session.status ?? "Not Started", updated_at: now }).eq("id", row.id);
  if (error) {
    // Without the session id the result could never be matched to the claim.
    console.error("claim identity: session not saved", error.message);
    await drop();
    return { ok: false, error: "Couldn't start the identity check. Please try again.", status: 500 };
  }
  await db.from("legacy_claim_events").insert({ claim_id: claimId, actor: "System", type: "system", event: "Claimant started the ID check (Didit)" });
  return { ok: true, satisfied: false, url };
}

/** Deleting an account deletes its claims: erase the claimants' ID data at Didit first. */
export async function eraseClaimIdentityData(ownerUserId: string): Promise<void> {
  const db = adminClient();
  const { data: claims } = await db.from("legacy_claims").select("id").eq("owner_user_id", ownerUserId);
  if (!claims?.length) return;
  const { data } = await db.from("legacy_claim_identity").select("didit_session_id")
    .in("claim_id", claims.map((c) => c.id)).not("didit_session_id", "is", null);
  let failed = 0;
  for (const r of data ?? []) {
    if (await eraseDiditSession(r.didit_session_id as string)) await db.from("didit_events").delete().eq("session_id", r.didit_session_id);
    else failed++;
  }
  if (failed) console.error(`claim identity: ${failed} Didit session(s) not erased for a deleted account; delete them in the Didit console`);
}
