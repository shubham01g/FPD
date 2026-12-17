// /public/partner — the Partner Program onboarding page without a sign-in
// (client fix list 2026-12-16, item 4: "A business does not need to signup
// for a regular account").
//
// GET  /invite/:code         what an admin's invite link is for: the
//                            organization, whether the setup fee was waived,
//                            and a masked hint of the address the login goes to
// POST /invite/:code/claim   a WAIVED invite: activates the record at once,
//                            creates the partner sign-in for the invited
//                            address and emails the temporary password
// POST /checkout             pay the setup fee on Stripe Checkout. With
//                            inviteCode the login is the invited address;
//                            without, the business email typed on the form.
//                            The webhook (stripeWebhook.ts) creates the sign-in
//                            and sends the welcome once Stripe confirms.
//
// Nothing here returns a password. It only ever goes to the login address by
// email, so holding an invite link is not enough to get into the dashboard.
import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { stripe, stripeMode } from "../lib/stripe.ts";
import { billingPaused, returnOrigin, taxEnabled } from "../lib/billingConfig.ts";
import { CatalogError, productPrice } from "../lib/billing/catalog.ts";
import { EMAIL_CONFIGURED, linkOrigin } from "../lib/email.ts";
import {
  activateInvitedPartner, ensurePartnerLogin, orgDetailsFrom, PARTNERSHIPS_MAILBOX, sendPartnerWelcome,
} from "../lib/partners.ts";

const partnerPublic = new Hono();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const codeOf = (v: unknown) => String(v ?? "").trim().slice(0, 20).toUpperCase().replace(/[^A-Z0-9-]/g, "");
const meta = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
const INVALID = "This partner invite link is no longer valid. Ask Final Pass Down for a new one.";

/** "jane@carterlaw.com" → "j•••@carterlaw.com": enough to recognise, not to harvest. */
export function maskEmail(email: string | null | undefined): string {
  const e = String(email ?? "").trim();
  const at = e.indexOf("@");
  if (at < 1) return "";
  return `${e[0]}•••${e.slice(at)}`;
}

async function loadInvite(code: string) {
  if (!code) return { status: 404 as const, error: INVALID };
  const { data, error } = await adminClient().from("partners")
    .select("id, organization_name, organization_type, contact_name, contact_email, status, setup_fee_waived")
    .eq("partner_code", code).maybeSingle();
  if (error) return { status: 500 as const, error: error.message };
  if (!data || data.status !== "invited") return { status: 404 as const, error: INVALID };
  if (!data.contact_email || !EMAIL_RE.test(String(data.contact_email))) {
    return { status: 409 as const, error: `This invite has no email address to send your login to. Write to ${PARTNERSHIPS_MAILBOX}.` };
  }
  return { invite: data };
}

partnerPublic.get("/invite/:code", async (c) => {
  const found = await loadInvite(codeOf(c.req.param("code")));
  if (!found.invite) return c.json({ error: found.error }, found.status);
  const i = found.invite;
  return c.json({
    invite: {
      organization_name: i.organization_name, organization_type: i.organization_type,
      contact_name: i.contact_name || "", waived: Boolean(i.setup_fee_waived), login_hint: maskEmail(i.contact_email),
    },
  });
});

// POST /public/partner/invite/:code/claim { org } — a waived invite.
partnerPublic.post("/invite/:code/claim", async (c) => {
  const code = codeOf(c.req.param("code"));
  const found = await loadInvite(code);
  if (!found.invite) return c.json({ error: found.error }, found.status);
  if (!found.invite.setup_fee_waived) return c.json({ error: "This invite needs the one-time setup fee. Continue to payment." }, 409);

  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const details = orgDetailsFrom((body.org ?? {}) as Record<string, unknown>);
  if (!details.orgName || details.orgName.length < 2) return c.json({ error: "Enter your organization's name" }, 400);
  if (!details.contactName) return c.json({ error: "Enter the primary contact's name" }, 400);
  // The login and the contact address stay the invited one: whoever holds
  // the link can't redirect the credentials to another inbox.
  const loginEmail = String(found.invite.contact_email);
  details.contactEmail = loginEmail;

  try {
    const login = await ensurePartnerLogin(loginEmail, details.contactName);
    const partner = await activateInvitedPartner({ code, userId: login.userId, details });
    if (!partner) return c.json({ error: INVALID }, 404);
    const welcome = await sendPartnerWelcome(String(partner.id), { origin: linkOrigin(c.req.header("origin")), tempPassword: login.tempPassword });
    return c.json({
      activated: true, emailed: welcome.sent, login_hint: maskEmail(login.email),
      existingAccount: !login.tempPassword,
      ...(welcome.sent ? {} : { note: `Your account is active, but the welcome email couldn't be sent. Write to ${PARTNERSHIPS_MAILBOX} and we'll resend your login.` }),
    });
  } catch (err) {
    console.error("partner claim failed:", err);
    return c.json({ error: err instanceof Error ? err.message : "Activation failed" }, 500);
  }
});

// POST /public/partner/checkout { inviteCode?, org } — Stripe Checkout for the
// setup fee, no sign-in. Returns { url }.
partnerPublic.post("/checkout", async (c) => {
  if (!stripeMode()) return c.json({ error: "Card payments are being set up. Please try again shortly." }, 503);
  if (billingPaused()) return c.json({ error: "Billing is being updated. Please try again in a few minutes." }, 503);
  if (!EMAIL_CONFIGURED) return c.json({ error: `Online sign-up isn't available right now. Write to ${PARTNERSHIPS_MAILBOX} to join.` }, 503);
  const origin = returnOrigin(c);
  if (!origin) return c.json({ error: "Billing return address is not configured (APP_URL)" }, 500);

  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const org = (body.org ?? {}) as Record<string, unknown>;
  const orgName = meta(org.name);
  if (orgName.length < 2) return c.json({ error: "Enter your organization's name" }, 400);
  const contactName = meta(org.contact);
  if (!contactName) return c.json({ error: "Enter the primary contact's name" }, 400);

  const inviteCode = codeOf(body.inviteCode);
  let loginEmail: string;
  if (inviteCode) {
    const found = await loadInvite(inviteCode);
    if (!found.invite) return c.json({ error: found.error }, found.status);
    if (found.invite.setup_fee_waived) return c.json({ error: "Your setup fee was waived. Use \"Activate my partner account\" instead.", waived: true }, 409);
    loginEmail = String(found.invite.contact_email).trim().toLowerCase();
  } else {
    loginEmail = meta(org.email).toLowerCase();
    if (!EMAIL_RE.test(loginEmail)) return c.json({ error: "Enter a valid business email. Your login is sent there." }, 400);
  }

  try {
    const { product, priceId } = await productPrice("partner_setup");
    const metadata: Record<string, string> = {
      purchaseType: "partner_setup", productSlug: product.slug, publicCheckout: "1", loginEmail,
      orgName, orgType: meta(org.type, 40), contactName, contactEmail: loginEmail,
      contactPhone: meta(org.phone, 40), website: meta(org.website),
      // Stripe caps a metadata value at 500 characters.
      why: meta(org.why, 450),
      ...(inviteCode ? { inviteCode } : {}),
    };
    const back = inviteCode ? `/partner?ref=${encodeURIComponent(inviteCode)}&` : "/partner?";
    const tax = taxEnabled();
    const session = await stripe<{ id: string; url: string }>("POST", "/checkout/sessions", {
      mode: "payment",
      customer_email: loginEmail,
      customer_creation: "always",
      adaptive_pricing: { enabled: false },
      payment_method_types: ["card", "link"],
      allow_promotion_codes: false,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}${back}payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}${back}payment=cancelled`,
      metadata,
      payment_intent_data: { metadata },
      invoice_creation: { enabled: true, invoice_data: { metadata } },
      ...(tax ? { automatic_tax: { enabled: true }, billing_address_collection: "required" } : {}),
    });
    return c.json({ url: session.url, login_hint: maskEmail(loginEmail) });
  } catch (err) {
    if (err instanceof CatalogError) return c.json({ error: err.message }, err.status);
    console.error("public partner checkout failed:", err);
    return c.json({ error: err instanceof Error ? err.message : "Could not open checkout" }, 500);
  }
});

export default partnerPublic;
