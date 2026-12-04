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
import { adminClient } from "./supabaseAdmin.ts";
import { defaultOrigin } from "./origins.ts";
import { EMAIL_CONFIGURED, noticeEmail, sendEmail } from "./email.ts";

export const PARTNER_TIERS = [
  { tier: 1, rate: 20, min: 1, label: "1–50 active accounts" },
  { tier: 2, rate: 25, min: 51, label: "51–100 active accounts" },
  { tier: 3, rate: 30, min: 101, label: "101+ active accounts" },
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

/**
 * The partner's welcome email with their dashboard link. Sent once per
 * partner (welcome_sent_at) unless `force` (the admin's "Resend").
 * Never throws: a failed email must not undo an activation.
 */
export async function sendPartnerWelcome(partnerId: string, o: { origin?: string | null; force?: boolean } = {}): Promise<{ sent: boolean; reason?: string }> {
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
    const to = String(p.contact_email || signInEmail).trim();
    if (!to) return { sent: false, reason: "No email address on the partner record" };
    const rate = Math.round(Number(p.commission_rate ?? 0.2) * 100);
    const org = String(p.organization_name ?? "Your organization");

    await sendEmail({
      to,
      ...noticeEmail({
        name: String(p.contact_name || "").trim() || org,
        heading: "Your partner dashboard is ready",
        paragraphs: [
          `${org} is now a Final Pass Down partner. You start on Tier ${p.tier ?? 1}: ${rate}% of what every member you refer pays for their plan, for as long as they stay subscribed. Your tier rises automatically at 51 and 101 active accounts.`,
          "Your partner dashboard has your referral link, the accounts you've referred, your earnings and your payouts.",
          signInEmail ? `Sign in with ${signInEmail} to open it.` : "Sign in to open it.",
        ],
        button: { href: partnerDashboardUrl(o.origin), label: "Open my partner dashboard" },
        category: "partnership_welcome",
        replyTo: PARTNERSHIPS_MAILBOX,
        footnote: `Questions? Reply to this email or write to ${PARTNERSHIPS_MAILBOX}.`,
      }),
    });
    await db.from("partners").update({ welcome_sent_at: new Date().toISOString() }).eq("id", p.id);
    return { sent: true };
  } catch (err) {
    console.error("partner welcome email failed:", err);
    return { sent: false, reason: err instanceof Error ? err.message : "send failed" };
  }
}
