// Backs WLEntitlementContext.tsx (White Label Studio paywall) and
// DisasterRecovery.tsx (48-hour emergency vault bypass).
//
// Both pieces of state used to live in localStorage, so a user could unlock a
// paid add-on from devtools. wl_entitlements and disaster_recovery_state grant
// owner SELECT only and carry no user write policy, so these service-role
// routes are the sole way either flag can be set. The client reads its own row
// directly and treats it as read-only.
import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { EMAIL_CONFIGURED, MAILBOX, noticeEmail, sendEmail } from "../lib/email.ts";
import { defaultOrigin } from "../lib/origins.ts";
import { markDeleted } from "../lib/auditMeta.ts";
import { recoveryWindowMinutes } from "../lib/didit.ts";
import { identityEnforced } from "../lib/identity.ts";

/* ── White Label entitlement ─────────────────────────────────────── */

export const wlEntitlements = new Hono();

// GET /admin/wl-entitlements/:userId
wlEntitlements.get("/:userId", async (c) => {
  const userId = c.req.param("userId");
  const { data, error } = await adminClient()
    .from("wl_entitlements")
    .select("*, wl_packages(name)")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ entitlement: data });
});

// PUT /admin/wl-entitlements/:userId — grant. Mirrors the rule the client has
// always enforced locally: no confirmed payment reference, no unlock.
wlEntitlements.put("/:userId", async (c) => {
  const userId = c.req.param("userId");
  const body = await c.req.json().catch(() => ({}));
  if (!body.package_id || !body.payment_ref) {
    return c.json({ error: "'package_id' and 'payment_ref' are required to grant an entitlement" }, 400);
  }

  const admin = c.get("admin") as { id?: string } | undefined;
  const { data, error } = await adminClient()
    .from("wl_entitlements")
    .upsert({
      user_id: userId,
      entitled: true,
      package_id: body.package_id,
      payment_ref: body.payment_ref,
      granted_at: new Date().toISOString(),
      granted_by: admin?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ entitlement: data });
});

// DELETE /admin/wl-entitlements/:userId — refund / chargeback / cancellation.
// The row is kept (not deleted) so the grant history stays auditable.
wlEntitlements.delete("/:userId", async (c) => {
  const userId = c.req.param("userId");
  const { data, error } = await adminClient()
    .from("wl_entitlements")
    .update({ entitled: false, payment_ref: null, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .select()
    .maybeSingle();
  if (error) return c.json({ error: error.message }, 500);
  if (!data) return c.json({ error: "No entitlement row for that user" }, 404);
  return c.json({ entitlement: data });
});

/* ── Disaster recovery add-on + bypass window ────────────────────── */

export const drState = new Hono();

/* Tells the account holder their emergency access changed. Returns whether
   the email really went out, so the admin screen can say so honestly.
   `awaitingIdentity`: the grant waits for the member's Didit check
   (DIDIT_ENFORCE on), so the email asks them to verify instead. */
async function notifyHolder(userId: string, granted: boolean, expiresAt?: string, awaitingIdentity = false): Promise<boolean> {
  if (!EMAIL_CONFIGURED) return false;
  const { data: u } = await adminClient().from("users").select("email, full_name").eq("id", userId).maybeSingle();
  if (!u?.email) return false;
  try {
    await sendEmail({
      to: u.email,
      ...noticeEmail({
        name: u.full_name ?? "",
        heading: awaitingIdentity ? "Verify your identity to open Emergency Recovery"
          : granted ? "Emergency vault access opened" : "Emergency vault access closed",
        paragraphs: awaitingIdentity
          ? ["A Final Pass Down administrator approved temporary emergency access to your vault.",
             "Before it opens, please confirm it's you with a quick identity check (a photo ID and a short selfie, or just a selfie if you've verified before). Open Disaster Protection and choose \"Verify my identity\". The access window starts once the check passes.",
             "If you did not ask for this, reply to this email straight away."]
          : granted
          ? [`A Final Pass Down administrator opened a temporary emergency access window on your vault${expiresAt ? `, open until ${new Date(expiresAt).toUTCString()}` : ""}.`,
             "During this window you can download a full copy of your vault from Disaster Protection, even without the add-on.",
             "If you did not ask for this, reply to this email straight away."]
          : ["The temporary emergency access window on your vault has been closed by a Final Pass Down administrator."],
        button: awaitingIdentity ? { href: `${defaultOrigin()}/dashboard?page=disaster-recovery`, label: "Verify my identity" }
          : granted ? { href: `${defaultOrigin()}/dashboard`, label: "Open my vault" } : null,
        replyTo: MAILBOX.support,
        category: "disaster-recovery",
      }),
    });
    return true;
  } catch (err) {
    console.error("disaster-recovery: notify failed", err);
    return false;
  }
}

// GET /admin/disaster-recovery — every row with an add-on or a bypass, so
// the admin screen shows real state after a reload. Each carries the latest
// Emergency Recovery identity check (`identity`), and `identityEnforced`
// says whether new grants wait for one.
drState.get("/", async (c) => {
  const db = adminClient();
  const { data, error } = await db
    .from("disaster_recovery_state")
    .select("*")
    .or("bypass_granted.eq.true,addon_active.eq.true");
  if (error) return c.json({ error: error.message }, 500);
  const ids = (data ?? []).map((s) => s.user_id);
  const latest = new Map<string, unknown>();
  if (ids.length) {
    const { data: checks } = await db.from("identity_verifications")
      .select("id, user_id, workflow, status, review_reason, didit_status, created_at, decided_at, override_at")
      .eq("purpose", "emergency_recovery").in("user_id", ids).order("created_at", { ascending: false }).limit(1000);
    for (const ch of checks ?? []) if (!latest.has(ch.user_id)) latest.set(ch.user_id, ch);
  }
  return c.json({
    states: (data ?? []).map((s) => ({ ...s, identity: latest.get(s.user_id) ?? null })),
    identityEnforced: identityEnforced(),
  });
});

// GET /admin/disaster-recovery/:userId
drState.get("/:userId", async (c) => {
  const userId = c.req.param("userId");
  const { data, error } = await adminClient()
    .from("disaster_recovery_state")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ state: data });
});

// PUT /admin/disaster-recovery/:userId — set add-on and/or open a bypass
// window. `bypass_minutes` lets an admin issue something shorter than the 48h
// default; omitting it uses the full window. With DIDIT_ENFORCE on, the grant
// is stored with no expiry and waits for the member's identity check; the
// window then starts at the approval (lib/identity.ts openRecoveryWindow).
drState.put("/:userId", async (c) => {
  const userId = c.req.param("userId");
  const body = await c.req.json().catch(() => ({}));
  const admin = c.get("admin") as { id?: string } | undefined;
  const now = new Date();

  const patch: Record<string, unknown> = {
    user_id: userId,
    updated_at: now.toISOString(),
  };

  if ("addon_active" in body) patch.addon_active = Boolean(body.addon_active);

  if (body.grant_bypass) {
    if (!body.reason) {
      return c.json({ error: "'reason' is required when granting a bypass" }, 400);
    }
    const minutes = recoveryWindowMinutes(body.bypass_minutes);
    const awaitIdentity = identityEnforced();

    patch.bypass_granted = true;
    patch.bypass_granted_at = now.toISOString();
    patch.bypass_granted_by = admin?.id ?? null;
    patch.bypass_window_minutes = minutes;
    patch.bypass_identity_required = awaitIdentity;
    patch.bypass_verification_id = null;
    patch.bypass_verified_at = null;
    patch.bypass_expires_at = awaitIdentity ? null : new Date(now.getTime() + minutes * 60_000).toISOString();
    patch.bypass_reason = body.reason;
    if (typeof body.notes === "string") patch.bypass_notes = body.notes.trim().slice(0, 2000) || null;
  }

  const { data, error } = await adminClient()
    .from("disaster_recovery_state")
    .upsert(patch)
    .select()
    .single();
  if (error) return c.json({ error: error.message }, 500);
  const identityRequired = !!body.grant_bypass && data.bypass_identity_required === true;
  const notified = body.grant_bypass ? await notifyHolder(userId, true, data.bypass_expires_at ?? undefined, identityRequired) : false;
  return c.json({ state: data, notified, identityRequired });
});

// DELETE /admin/disaster-recovery/:userId/record — removes the member's
// Disaster Recovery record entirely (an expired bypass otherwise lingers as
// "EXPIRED" forever, because bypass_granted_at is kept). Refused while the
// member pays for the add-on through Stripe: deleting the row would switch off
// a feature they are paying for. Their account is not touched.
drState.delete("/:userId/record", async (c) => {
  const userId = c.req.param("userId");
  const db = adminClient();
  const { data: row, error: findErr } = await db
    .from("disaster_recovery_state").select("user_id, addon_active, addon_source, bypass_granted, bypass_expires_at")
    .eq("user_id", userId).maybeSingle();
  if (findErr) return c.json({ error: findErr.message }, 500);
  if (!row) return c.json({ error: "No disaster recovery record for that user" }, 404);
  if (row.addon_active && row.addon_source === "stripe") {
    return c.json({ error: "This member pays for the Disaster Recovery add-on. Cancel it in their billing first, then remove the record." }, 409);
  }
  const bypassOpen = row.bypass_granted && (!row.bypass_expires_at || new Date(row.bypass_expires_at).getTime() > Date.now());

  const { error } = await db.from("disaster_recovery_state").delete().eq("user_id", userId);
  if (error) return c.json({ error: error.message }, 500);

  const { data: u } = await db.from("users").select("full_name, email").eq("id", userId).maybeSingle();
  markDeleted(c, { kind: "disaster recovery record", name: u?.full_name ?? null, email: u?.email ?? null });
  // An open emergency window just closed: tell the holder, as Revoke does.
  return c.json({ deleted: true, notified: bypassOpen ? await notifyHolder(userId, false) : false });
});

// DELETE /admin/disaster-recovery/:userId — revoke an active bypass window
// immediately. The add-on itself (a paid subscription) is left untouched.
drState.delete("/:userId", async (c) => {
  const userId = c.req.param("userId");
  const { data, error } = await adminClient()
    .from("disaster_recovery_state")
    .update({
      bypass_granted: false,
      bypass_expires_at: null,
      bypass_reason: null,
      bypass_identity_required: false,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .select()
    .maybeSingle();
  if (error) return c.json({ error: error.message }, 500);
  if (!data) return c.json({ error: "No disaster recovery row for that user" }, 404);
  return c.json({ state: data, notified: await notifyHolder(userId, false) });
});
