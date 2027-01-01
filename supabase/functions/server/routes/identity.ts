// Member side of the Didit identity checks (DIDIT-PLAYBOOK.md §6.2, §6.5).
// Mounted at /account/identity behind requireUser. Deliberately no second
// factor gate: the Didit check is itself the strong proof, and someone using
// Emergency Recovery after a disaster may have lost their 2FA phone.
//
//   POST /session { purpose, consentText }  → { satisfied:true } | { url, verificationId, workflow }
//   POST /status  { purpose?, verificationId? } → { enforced, satisfied, identityVerifiedAt, idOnFile, pendingGrant, latest }
//   GET  /onboarding → { required, satisfied, latest, periodic }: must this member
//        pass an ID check before using their vault? (client 12-16,
//        lib/identitySettings.ts) And is their monthly face check due (client
//        12-19, item 2)? The random date itself is never sent.
import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { returnSite } from "../lib/origins.ts";
import { chooseWorkflow, grantAwaitsIdentity, isPurpose, nextCheckAt, periodicState, type IdentityPurpose } from "../lib/didit.ts";
import {
  approveIfSamePerson, diditConfig, diditFetch, identityEnforced, identitySchedule, identityVerifiedAt, type IdentityRow, lastVerifiedAt, reconcile,
  referenceFor, settledCheck,
} from "../lib/identity.ts";
import type { AuthedUser } from "../middleware/userAuth.ts";
import { diditReady, identitySwitches } from "../lib/identitySettings.ts";
import { inviteCheckPassed, markContactsVerified } from "../lib/contactInvites.ts";

const identity = new Hono();

const LIMIT_PER_HOUR = 5;
const LIMIT_PER_DAY = 12;
const IN_REVIEW = "Your identity check is already with our team. We'll email you as soon as it's decided, so there's no need to do it again.";

const STATUS_COLS = "id, user_id, purpose, workflow, status, review_reason, didit_session_id, didit_status, decided_at, created_at, override_at";

async function audit(user: AuthedUser, action: string, targetId: string | null, metadata: Record<string, unknown> = {}) {
  const { error } = await adminClient().from("audit_logs").insert({
    actor_id: user.id, actor_email: user.email, action, target_type: "identity_verification",
    target_id: targetId, severity: "info", metadata,
  });
  if (error) console.error(`audit ${action} failed:`, error.message);
}

async function recoveryState(userId: string) {
  const { data } = await adminClient().from("disaster_recovery_state")
    .select("bypass_granted, bypass_granted_at, bypass_expires_at, bypass_identity_required")
    .eq("user_id", userId).maybeSingle();
  return data;
}

/**
 * Must this member pass Didit checks to use their vault: the ID check after
 * paying, then the monthly face check? Only while Admin → Identity Checks →
 * "New members must verify their ID" is on, Didit is set up, the member has a
 * plan and isn't staff, and joined on or after the switch date (none = all).
 */
async function memberChecksApply(userId: string): Promise<boolean> {
  const [sw, { data: u }] = await Promise.all([
    identitySwitches(),
    adminClient().from("users").select("plan, created_at, is_admin").eq("id", userId).maybeSingle(),
  ]);
  const joined = u?.created_at ? Date.parse(u.created_at) : 0;
  return sw.membersRequired && diditReady() && !!u && !u.is_admin && (u.plan ?? "none") !== "none"
    && (!sw.membersSince || joined >= Date.parse(sw.membersSince));
}

/** The monthly check's state. A verified member with no date yet gets a first
 *  random one from today, so nobody is asked the moment this ships. */
async function periodicFor(userId: string, verifiedAt: string) {
  let sched = await identitySchedule(userId);
  if (!sched) {
    const row = { user_id: userId, next_check_at: nextCheckAt(new Date()).toISOString(), last_verified_at: verifiedAt };
    await adminClient().from("identity_schedule").upsert(row, { onConflict: "user_id", ignoreDuplicates: true });
    sched = (await identitySchedule(userId)) ?? row;
  }
  const s = periodicState(sched.next_check_at);
  if (!s.due) return { due: false, blocked: false, blockAt: null, inReview: false, latest: null };
  // A check started since the date came due: in review counts as done for now
  // (a paying member is never stuck behind our own review queue).
  const { data: found } = await adminClient().from("identity_verifications").select(STATUS_COLS)
    .eq("user_id", userId).gte("created_at", sched.next_check_at).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const latest = found ? await reconcile(found as unknown as IdentityRow) : null;
  const inReview = latest?.status === "in_review";
  return {
    due: !inReview, blocked: s.blocked && !inReview, blockAt: s.blockAt, inReview,
    latest: latest ? { id: latest.id, status: latest.status, reviewReason: latest.review_reason, createdAt: latest.created_at } : null,
  };
}

/** Is the purpose already met, so no new check (and no cost) is needed? */
async function isSatisfied(user: AuthedUser, purpose: IdentityPurpose): Promise<boolean> {
  const userId = user.id;
  // Each new invitation asks for a check, even of someone already verified;
  // for them it is only the face (client 12-31).
  if (purpose === "contact_invite") return await inviteCheckPassed(user);
  if (purpose === "periodic") {
    const verifiedAt = await identityVerifiedAt(userId);
    // No ID on file: the monthly check is the full ID check.
    if (!verifiedAt) return false;
    return !(await periodicFor(userId, verifiedAt)).due;
  }
  if (purpose !== "emergency_recovery") return !!(await identityVerifiedAt(userId));
  // Emergency Recovery: met once the pending grant has been opened. A new
  // grant always needs a new check, so there's nothing to reuse.
  const s = await recoveryState(userId);
  return !!s?.bypass_granted && !grantAwaitsIdentity(s);
}

// POST /account/identity/session
identity.post("/session", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const body = await c.req.json().catch(() => ({})) as { purpose?: string; consentText?: string };
  const purpose = body.purpose;
  if (!isPurpose(purpose)) return c.json({ error: "Unknown check." }, 400);

  if (purpose === "emergency_recovery") {
    const s = await recoveryState(user.id);
    if (!grantAwaitsIdentity(s)) {
      if (s?.bypass_granted && s.bypass_expires_at) return c.json({ satisfied: true });
      return c.json({ error: "There is no Emergency Recovery request waiting for an identity check.", code: "no_pending_grant" }, 409);
    }
  } else if (await isSatisfied(user, purpose)) {
    // They already passed a check since the invitation was sent: no new one
    // would run, so the accepted invitations are marked here.
    if (purpose === "contact_invite") await markContactsVerified(user.id);
    return c.json({ satisfied: true });
  }

  // An ID check already waiting for our team: a second one changes nothing and
  // looked like an endless loop (client 12-27).
  if (purpose !== "emergency_recovery" && purpose !== "periodic") {
    const settled = await settledCheck(user.id);
    if (settled && purpose === "contact_invite" && await approveIfSamePerson(settled)) return c.json({ satisfied: true });
    if (settled?.status === "declined") {
      return c.json({ error: "Final Pass Down is only for people aged 18 or older. If your ID was read wrongly, contact Final Pass Down support.", code: "under_18" }, 409);
    }
    if (settled) {
      return c.json({ error: IN_REVIEW, code: "in_review" }, 409);
    }
  }
  // The same for a face check that waits for our team (settledCheck only looks at IDs).
  if (purpose === "contact_invite") {
    const { data: last } = await adminClient().from("identity_verifications").select("status")
      .eq("user_id", user.id).eq("purpose", purpose).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (last?.status === "in_review") return c.json({ error: IN_REVIEW, code: "in_review" }, 409);
  }

  const consentText = String(body.consentText ?? "").trim().slice(0, 4000);
  if (!consentText) return c.json({ error: "Please agree to the identity check first.", code: "consent_required" }, 400);

  const cfg = diditConfig();
  if (!cfg.apiKey || !cfg.kycWorkflowId) {
    return c.json({ error: "Identity checks aren't switched on yet. Please try again later.", code: "not_configured" }, 503);
  }

  const db = adminClient();
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const [{ count: lastHour }, { count: lastDay }] = await Promise.all([
    db.from("identity_verifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", hourAgo),
    db.from("identity_verifications").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", dayAgo),
  ]);
  if ((lastHour ?? 0) >= LIMIT_PER_HOUR || (lastDay ?? 0) >= LIMIT_PER_DAY) {
    return c.json({ error: "Too many identity checks started. Please wait an hour and try again.", code: "rate_limited" }, 429);
  }

  const prior = await referenceFor(user, purpose);
  let workflow = chooseWorkflow({ kycOnFile: !!prior, biometricConfigured: !!cfg.biometricWorkflowId });
  // The reference face is found by vendor_data: reuse the approved ID check's.
  let vendorData = workflow === "biometric" ? (prior?.vendorData ?? user.id) : user.id;
  const now = new Date().toISOString();

  const { data: row, error: insErr } = await db.from("identity_verifications").insert({
    user_id: user.id, purpose, workflow, vendor_data: vendorData, consent_text: consentText, consented_at: now,
  }).select("*").single();
  if (insErr || !row) {
    console.error("identity: insert failed", insErr?.message);
    return c.json({ error: "Couldn't start the identity check. Please try again." }, 500);
  }

  const site = returnSite(c.req.header("Origin"));
  const create = (workflowId: string) => diditFetch("/session/", {
    method: "POST",
    body: JSON.stringify({
      workflow_id: workflowId,
      vendor_data: vendorData,
      callback: `${site}/verify/return?v=${row.id}`,
      metadata: { purpose, verificationId: row.id },
    }),
  });

  let res: Response;
  try {
    res = await create(workflow === "biometric" ? cfg.biometricWorkflowId : cfg.kycWorkflowId);
    // No stored reference face at Didit (e.g. the ID session aged out of
    // retention) → Didit answers 400. Fall back to a full ID check;
    // applyDecision then compares it with the ID on file.
    if (!res.ok && workflow === "biometric" && res.status === 400) {
      await res.body?.cancel();
      console.warn("identity: face check refused by Didit, falling back to a full ID check");
      workflow = "kyc"; vendorData = user.id;
      await db.from("identity_verifications").update({ workflow, vendor_data: vendorData }).eq("id", row.id);
      res = await create(cfg.kycWorkflowId);
    }
  } catch (err) {
    console.error("identity: Didit unreachable", err instanceof Error ? err.message : err);
    await db.from("identity_verifications").delete().eq("id", row.id);
    return c.json({ error: "The identity check service is temporarily unavailable. Please try again in a few minutes." }, 502);
  }
  if (!res.ok) {
    console.error(`identity: Didit session create ${res.status}`, (await res.text().catch(() => "")).slice(0, 300));
    await db.from("identity_verifications").delete().eq("id", row.id);
    return c.json({ error: "The identity check service is temporarily unavailable. Please try again in a few minutes." }, 502);
  }

  const s = await res.json().catch(() => ({})) as { session_id?: string; url?: string; status?: string };
  const sessionId = String(s.session_id ?? ""), url = String(s.url ?? "");
  if (!sessionId || !url) {
    await db.from("identity_verifications").delete().eq("id", row.id);
    return c.json({ error: "The identity check service is temporarily unavailable. Please try again in a few minutes." }, 502);
  }

  // Didit hands back the member's unfinished session for the same workflow
  // and vendor_data instead of a new one. Move this request onto that row.
  const { data: existing } = await db.from("identity_verifications").select("id")
    .eq("didit_session_id", sessionId).neq("id", row.id).maybeSingle();
  if (existing) {
    await db.from("identity_verifications").delete().eq("id", row.id);
    await db.from("identity_verifications").update({
      purpose, workflow, vendor_data: vendorData, status: "pending", consent_text: consentText, consented_at: now,
      // A grant made since the old session started must count it as fresh.
      created_at: now, updated_at: now,
    }).eq("id", existing.id);
    await audit(user, "identity.check_started", existing.id, { purpose, workflow, resumed: true });
    return c.json({ url, verificationId: existing.id, workflow });
  }

  await db.from("identity_verifications").update({
    didit_session_id: sessionId, session_url: url, didit_status: s.status ?? "Not Started", updated_at: new Date().toISOString(),
  }).eq("id", row.id);
  await audit(user, "identity.check_started", row.id, { purpose, workflow });
  return c.json({ url, verificationId: row.id, workflow });
});

// POST /account/identity/status
identity.post("/status", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const body = await c.req.json().catch(() => ({})) as { purpose?: string; verificationId?: string };
  const db = adminClient();

  let q = db.from("identity_verifications").select(STATUS_COLS).eq("user_id", user.id);
  if (body.verificationId) q = q.eq("id", body.verificationId);
  else if (isPurpose(body.purpose)) q = q.eq("purpose", body.purpose);
  const { data: found } = await q.order("created_at", { ascending: false }).limit(1).maybeSingle();

  let latest = found ? await reconcile(found as unknown as IdentityRow) : null;
  const purpose: IdentityPurpose = isPurpose(body.purpose) ? body.purpose
    : isPurpose(latest?.purpose) ? latest!.purpose as IdentityPurpose : "settings";
  // A check in review counts wherever it was started from, and even if another
  // was opened after it: otherwise the page offers "Verify" again.
  if (!body.verificationId && purpose !== "emergency_recovery" && purpose !== "periodic") {
    const settled = await settledCheck(user.id);
    if (settled && !(purpose === "contact_invite" && await approveIfSamePerson(settled))) latest = settled;
  }
  const [satisfied, verifiedAt, prior, state, lastAt, applies] = await Promise.all([
    isSatisfied(user, purpose), identityVerifiedAt(user.id), referenceFor(user, purpose), recoveryState(user.id),
    lastVerifiedAt(user.id), memberChecksApply(user.id),
  ]);
  // Account & Profile → Security shows only the last date, and "Verify" only
  // when the next random check is due (client 12-19, item 3).
  const periodicDue = applies && !!verifiedAt && (await periodicFor(user.id, verifiedAt)).due;

  return c.json({
    enforced: identityEnforced(),
    satisfied,
    identityVerifiedAt: verifiedAt,
    idOnFile: !!prior,
    lastVerifiedAt: lastAt,
    periodicDue,
    pendingGrant: grantAwaitsIdentity(state),
    latest: latest
      ? { id: latest.id, purpose: latest.purpose, workflow: latest.workflow, status: latest.status, reviewReason: latest.review_reason, decidedAt: latest.decided_at, createdAt: latest.created_at }
      : null,
  });
});

// GET /account/identity/onboarding
// Asked once a member has a plan. Required only when the switch is on, Didit
// is set up, the member joined on or after the switch date, and they are not
// staff. A check waiting for a person's review counts as done for now, so a
// paying member is never stuck behind our own review queue.
identity.get("/onboarding", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const db = adminClient();
  const required = await memberChecksApply(user.id);
  if (!required) return c.json({ required: false, satisfied: true, latest: null, periodic: null });

  const verifiedAt = await identityVerifiedAt(user.id);
  if (verifiedAt) return c.json({ required: true, satisfied: true, latest: null, periodic: await periodicFor(user.id, verifiedAt) });
  const { data: found } = await db.from("identity_verifications").select(STATUS_COLS)
    .eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const newest = found ? await reconcile(found as unknown as IdentityRow) : null;
  const latest = newest?.status === "approved" ? newest : (await settledCheck(user.id)) ?? newest;
  const satisfied = latest?.status === "approved" || latest?.status === "in_review";
  return c.json({
    required: true, satisfied, periodic: null,
    latest: latest ? { id: latest.id, status: latest.status, reviewReason: latest.review_reason, createdAt: latest.created_at } : null,
  });
});

export default identity;
