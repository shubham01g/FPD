// Partner Program helpers shared by the admin routes, the partner's own
// routes and the Stripe webhook (client feedback 2026-12-04).
//
// - activateInvitedPartner: an admin-invited record ('invited') becomes the
//   signed-in person's partner, either after the $599 setup fee is paid
//   (webhook) or at once when an admin waived the fee (POST
//   /account/partner/claim). Both paths do the same update.
// - sendPartnerWelcome: the partner's welcome email. It links to the partner
//   DASHBOARD (/partner). The referral link lives in the dashboard, not in the
//   email (the client: "Partner is supposed to be sent dashboard link").
//
// Partner logins (client fix list 2026-12-16, item 4): a business invited by
// an admin no longer signs up for a member account. When its record becomes
// active (setup fee paid, or waived), ensurePartnerLogin creates a sign-in
// for the invited address with a temporary password, and the welcome email
// carries that password and a link to /partner/login. app_metadata (only the
// server can write it) marks the account:
//   partner_only          the sign-in opens the partner dashboard, never the
//                         member dashboard (App.tsx sends it to /partner)
//   must_change_password  the dashboard asks for a new password first;
//                         POST /account/password clears it
// An address that already has a member account keeps it: the partner record
// is linked to it and the email says to use the existing password.
import { adminClient } from "./supabaseAdmin.ts";
import { defaultOrigin } from "./origins.ts";
import { EMAIL_CONFIGURED, partnerWelcomeEmail, sendEmail } from "./email.ts";
import { launchGateMetadata } from "./launchGate.ts";

export const PARTNER_TIERS = [
  { tier: 1, rate: 10, min: 1, label: "1–50 active accounts" },
  { tier: 2, rate: 15, min: 51, label: "51–100 active accounts" },
  { tier: 3, rate: 20, min: 101, label: "101+ active accounts" },
] as const;

export const PARTNERSHIPS_MAILBOX = "partnerships@finalpassdown.com";

const clean = (v: unknown, max = 200) => {
  const s = String(v ?? "").trim().slice(0, max);
  return s.length ? s : null;
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Profile fields a partner may set on their own record (and an admin too). */
export const PARTNER_SELF_FIELDS = {
  organization_name: 200, legal_name: 200, general_email: 200, main_phone: 40, website: 200,
  street_address: 200, city: 100, state: 60, zip: 20,
  contact_name: 200, contact_title: 120, contact_phone: 40,
} as const;

/** Extra fields only an admin may set on the partners row. */
export const PARTNER_ADMIN_FIELDS = {
  ...PARTNER_SELF_FIELDS, organization_type: 40, contact_email: 200,
} as const;

/**
 * Picks the allowed profile fields out of a request body. Returns the patch,
 * or an error message for a malformed value. Fields not in the body are left
 * out; an empty string clears an optional field.
 */
export function pickProfile(body: Record<string, unknown>, allowed: Record<string, number>): { patch: Record<string, string | null>; error?: string } {
  const patch: Record<string, string | null> = {};
  for (const [key, max] of Object.entries(allowed)) {
    if (!(key in body)) continue;
    patch[key] = clean(body[key], max);
  }
  if ("organization_name" in patch && (!patch.organization_name || patch.organization_name.length < 2)) {
    return { patch, error: "Enter the organization's name" };
  }
  if ("contact_email" in patch && (!patch.contact_email || !EMAIL_RE.test(patch.contact_email))) {
    return { patch, error: "Enter a valid contact email" };
  }
  if ("contact_name" in patch && !patch.contact_name) patch.contact_name = "";
  if (patch.general_email && !EMAIL_RE.test(patch.general_email)) return { patch, error: "Enter a valid general email" };
  return { patch };
}

/** Organisation details sent with the activation (the onboarding form). */
export interface OrgDetails {
  orgName?: string; orgType?: string; contactName?: string; contactEmail?: string;
  contactPhone?: string; website?: string; why?: string;
}

export function orgDetailsFrom(org: Record<string, unknown>): OrgDetails {
  return {
    orgName: clean(org.name) ?? undefined, orgType: clean(org.type, 40) ?? undefined,
    contactName: clean(org.contact) ?? undefined, contactEmail: clean(org.email) ?? undefined,
    contactPhone: clean(org.phone, 40) ?? undefined, website: clean(org.website) ?? undefined,
    why: clean(org.why, 2000) ?? undefined,
  };
}

/** Sameness check for an invite: only the invited address may claim it. */
export function sameEmail(invited: string | null | undefined, account: string | null | undefined): boolean {
  return !invited || String(invited).trim().toLowerCase() === String(account ?? "").trim().toLowerCase();
}

/**
 * Turns an invited record into the user's active partner. Returns the row,
 * or null when the record is no longer 'invited' (already claimed, removed).
 * The `.eq("status","invited")` guard makes two concurrent claims safe.
 */
export async function activateInvitedPartner(o: {
  code: string; userId: string; details: OrgDetails; checkoutSessionId?: string | null;
}): Promise<Record<string, unknown> | null> {
  const d = o.details;
  const update: Record<string, unknown> = {
    user_id: o.userId, status: "active", joined_at: new Date().toISOString(),
  };
  if (d.orgName) update.organization_name = d.orgName;
  if (d.orgType) update.organization_type = d.orgType;
  if (d.contactName) update.contact_name = d.contactName;
  if (d.contactEmail) update.contact_email = d.contactEmail;
  if (d.contactPhone) update.contact_phone = d.contactPhone;
  if (d.website) update.website = d.website;
  if (d.why) update.application_notes = d.why;
  if (o.checkoutSessionId) update.stripe_checkout_session_id = o.checkoutSessionId;

  let q = adminClient().from("partners").update(update)
    .eq("partner_code", o.code).eq("status", "invited");
  if (o.checkoutSessionId) q = q.is("stripe_checkout_session_id", null);
  const { data, error } = await q.select("*").maybeSingle();
  if (error) throw new Error(`partner activation failed: ${error.message}`);
  return data ?? null;
}

export const partnerDashboardUrl = (origin?: string | null) => `${origin || defaultOrigin()}/partner`;
export const partnerLoginUrl = (origin?: string | null) => `${origin || defaultOrigin()}/partner/login`;

/** A one-time password: 12 characters from a 31-letter alphabet without
 *  look-alikes (0/O, 1/I/L), about 59 bits. Same shape as concierge staff. */
export function partnerTempPassword(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const chars = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => alphabet[b % alphabet.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`;
}

/** Escapes LIKE wildcards so an address is matched literally. */
const likeLiteral = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

export interface PartnerLogin {
  userId: string;
  email: string;
  /** Set when this call created the sign-in or gave it a fresh temporary password. */
  tempPassword: string | null;
}

/** Whether an auth user is a partner-only sign-in still on its temporary password. */
async function stillOnTempPassword(userId: string): Promise<boolean> {
  const { data } = await adminClient().auth.admin.getUserById(userId);
  const meta = (data?.user?.app_metadata ?? {}) as Record<string, unknown>;
  return meta.partner_only === true && meta.must_change_password === true;
}

/** Gives a partner-only sign-in that never replaced its temporary password a
 *  new one (we don't keep the old one, so it can't be emailed again). */
async function reissueTempPassword(userId: string): Promise<string | null> {
  if (!(await stillOnTempPassword(userId))) return null;
  const temp = partnerTempPassword();
  const { error } = await adminClient().auth.admin.updateUserById(userId, { password: temp });
  if (error) throw new Error(`could not set a temporary password: ${error.message}`);
  return temp;
}

/**
 * The sign-in a partner record belongs to, for the invited address. Creates a
 * partner-only sign-in with a temporary password when the address has none.
 * An existing member account is reused as it is (its password is never
 * touched). Throws when the address belongs to a sign-in that has no member
 * row (admin or concierge staff), which can't own a partner record.
 */
export async function ensurePartnerLogin(email: string, fullName?: string | null): Promise<PartnerLogin> {
  const address = String(email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(address)) throw new Error("The partner record has no valid email address to sign in with.");
  const db = adminClient();
  const { data: found, error: findErr } = await db.from("users").select("id, email")
    .ilike("email", likeLiteral(address)).limit(1).maybeSingle();
  if (findErr) throw new Error(`account lookup failed: ${findErr.message}`);
  if (found) {
    // A webhook retried after the sign-in was made, or an admin resend: a
    // partner-only sign-in still on its temporary password gets a new one.
    return { userId: String(found.id), email: String(found.email), tempPassword: await reissueTempPassword(String(found.id)) };
  }

  const tempPassword = partnerTempPassword();
  const { data: created, error } = await db.auth.admin.createUser({
    email: address,
    password: tempPassword,
    email_confirm: true,
    // launchGateMetadata: the server may create a sign-in before launch day.
    user_metadata: { full_name: String(fullName ?? "").trim() || address.split("@")[0], ...(await launchGateMetadata(db)) },
    app_metadata: { partner_only: true, must_change_password: true },
  });
  if (error || !created?.user) {
    throw new Error(/already|registered|exists/i.test(error?.message ?? "")
      ? `${address} already has a Final Pass Down staff or admin sign-in. Use a different email for the partner.`
      : `could not create the partner sign-in: ${error?.message ?? "unknown error"}`);
  }
  return { userId: created.user.id, email: address, tempPassword };
}

/**
 * The partner's welcome email: the link to /partner/login and how to sign
 * in, with the temporary password when there is one. Sent once per partner
 * (welcome_sent_at) unless `force` (the admin's "Resend"). A resend to a
 * partner-only sign-in that never changed its temporary password issues a
 * new temporary password, since the first one isn't kept.
 * Never throws: a failed email must not undo an activation.
 */
export async function sendPartnerWelcome(
  partnerId: string,
  o: { origin?: string | null; force?: boolean; tempPassword?: string | null } = {},
): Promise<{ sent: boolean; reason?: string }> {
  if (!EMAIL_CONFIGURED) return { sent: false, reason: "Email sending isn't set up on this deployment." };
  const db = adminClient();
  try {
    const { data: p } = await db.from("partners")
      .select("id, user_id, organization_name, contact_name, contact_email, tier, commission_rate, status, welcome_sent_at")
      .eq("id", partnerId).maybeSingle();
    if (!p) return { sent: false, reason: "Partner not found" };
    if (p.status !== "active" || !p.user_id) return { sent: false, reason: "The partner hasn't activated their account yet." };
    if (p.welcome_sent_at && !o.force) return { sent: false, reason: "already sent" };

    // The dashboard opens for the sign-in that owns the record.
    const { data: owner } = await db.from("users").select("email").eq("id", p.user_id).maybeSingle();
    const signInEmail = String(owner?.email ?? p.contact_email ?? "");
    const to = String(signInEmail || p.contact_email).trim();
    if (!to) return { sent: false, reason: "No email address on the partner record" };
    const tempPassword = o.tempPassword ?? (o.force ? await reissueTempPassword(String(p.user_id)) : null);

    await sendEmail({
      to,
      ...partnerWelcomeEmail({
        contactName: String(p.contact_name || "").trim(),
        organization: String(p.organization_name ?? "Your organization"),
        tier: Number(p.tier ?? 1),
        rate: Math.round(Number(p.commission_rate ?? 0.1) * 100),
        link: partnerLoginUrl(o.origin),
        loginEmail: signInEmail || to,
        tempPassword,
      }),
    });
    await db.from("partners").update({ welcome_sent_at: new Date().toISOString() }).eq("id", p.id);
    return { sent: true };
  } catch (err) {
    console.error("partner welcome email failed:", err);
    return { sent: false, reason: err instanceof Error ? err.message : "send failed" };
  }
}
