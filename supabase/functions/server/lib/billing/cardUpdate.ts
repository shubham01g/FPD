// A new card for a member, added by an admin (client 12-30, item 4). The card
// is typed on Stripe's own page (Checkout in setup mode): the number never
// reaches our site or this server, only the brand, last 4 and expiry do.
//
// Saving charges nothing. applyCardUpdate makes the card the customer's
// default, moves the live subscriptions to it and replaces the White Glove
// card when there is one. It runs from the webhook and from the admin screen
// (whichever comes first); the mark on the SetupIntent makes it run once, so
// reopening an old link never puts an old card back.
import { adminClient } from "../supabaseAdmin.ts";
import { isLivemode, stripe } from "../stripe.ts";
import { findCustomer, getOrCreateCustomer } from "./customers.ts";
import { notifyOnce } from "./notify.ts";
import { ACCESS_STATUSES } from "./provision.ts";

// deno-lint-ignore no-explicit-any
type Obj = Record<string, any>;
const idOf = (v: unknown): string | null => typeof v === "string" ? v : (v as { id?: string } | null)?.id ?? null;

export const CARD_UPDATE_PURPOSE = "admin_card_update";

export interface CardOnFile { brand: string; last4: string | null; expiry: string | null; holder: string | null; zip: string | null }

export function describeCard(pm: Obj | null | undefined): CardOnFile | null {
  if (!pm || typeof pm !== "object") return null;
  const card = pm.card;
  return {
    brand: card?.brand ?? pm.type ?? "card",
    last4: card?.last4 ?? null,
    expiry: card?.exp_month ? `${String(card.exp_month).padStart(2, "0")}/${String(card.exp_year).slice(-2)}` : null,
    holder: pm.billing_details?.name ?? null,
    zip: pm.billing_details?.address?.postal_code ?? null,
  };
}

/** The live, paid subscriptions of an account (a comped plan has none at Stripe). */
async function paidSubscriptions(userId: string): Promise<{ id: string }[]> {
  const { data, error } = await adminClient().from("subscriptions").select("id, product_line")
    .eq("user_id", userId).in("status", ACCESS_STATUSES).not("id", "like", "comp%").order("product_line", { ascending: false });
  if (error) throw new Error(`subscriptions lookup failed: ${error.message}`);
  return data ?? [];
}

/** The card the next payment would use: the plan's own, else the customer's default. */
export async function cardOnFile(userId: string): Promise<CardOnFile | null> {
  const customer = await findCustomer(userId);
  if (!customer) return null;
  for (const sub of await paidSubscriptions(userId)) {
    const s = await stripe<Obj>("GET", `/subscriptions/${sub.id}`, {}, { expand: ["default_payment_method"] });
    if (s.default_payment_method) return describeCard(s.default_payment_method);
  }
  const c = await stripe<Obj>("GET", `/customers/${customer}`, {}, { expand: ["invoice_settings.default_payment_method"] });
  return describeCard(c.invoice_settings?.default_payment_method);
}

/** Opens Stripe's card page for this member. The link works for 24 hours. */
export async function startCardUpdate(user: { id: string; email: string; full_name: string | null }, site: string, adminEmail: string): Promise<{ url: string; sessionId: string }> {
  const customer = await getOrCreateCustomer(user.id, user.email, user.full_name);
  const metadata = { purpose: CARD_UPDATE_PURPOSE, userId: user.id, admin: adminEmail };
  const session = await stripe<{ id: string; url: string }>("POST", "/checkout/sessions", {
    mode: "setup", customer, client_reference_id: user.id, payment_method_types: ["card"],
    billing_address_collection: "required",
    metadata, setup_intent_data: { metadata },
    success_url: `${site}/card-saved`, cancel_url: `${site}/card-saved?cancelled=1`,
  });
  return { url: session.url, sessionId: session.id };
}

/** Puts the saved card to use. Returns the card, or null while it isn't saved yet. */
export async function applyCardUpdate(sessionId: string, expectUserId?: string): Promise<CardOnFile | null> {
  const session = await stripe<Obj>("GET", `/checkout/sessions/${sessionId}`, {}, { expand: ["setup_intent.payment_method"] });
  const userId = session.metadata?.userId as string | undefined;
  if (session.mode !== "setup" || session.metadata?.purpose !== CARD_UPDATE_PURPOSE || !userId) return null;
  if (expectUserId && userId !== expectUserId) return null;
  const si = session.setup_intent as Obj | null;
  const pm = si?.payment_method as Obj | null;
  if (session.status !== "complete" || !si || si.status !== "succeeded" || !pm) return null;
  const card = describeCard(pm);
  if (si.metadata?.applied === "1") return card;

  const customer = idOf(session.customer);
  if (!customer || customer !== await findCustomer(userId)) return null;
  await stripe("POST", `/customers/${customer}`, { invoice_settings: { default_payment_method: pm.id } });
  for (const sub of await paidSubscriptions(userId)) {
    await stripe("POST", `/subscriptions/${sub.id}`, { default_payment_method: pm.id });
    // Storage overage is charged to the card on our row (usage.ts).
    const { error } = await adminClient().from("subscriptions").update({ default_payment_method: pm.id }).eq("id", sub.id);
    if (error) throw new Error(`subscription card update failed: ${error.message}`);
  }
  // White Glove sessions are charged to their own saved card: replace it too.
  const { error: wgErr } = await adminClient().from("wg_payment_methods").update({
    stripe_customer_id: customer, stripe_payment_method: pm.id, card_brand: card!.brand, card_last4: card!.last4, card_expiry: card!.expiry,
    cardholder_name: card!.holder, updated_at: new Date().toISOString(),
  }).eq("user_id", userId).eq("livemode", isLivemode());
  if (wgErr) throw new Error(`White Glove card update failed: ${wgErr.message}`);

  await stripe("POST", `/setup_intents/${si.id}`, { metadata: { applied: "1" } });
  // The member always hears about a card change they didn't make themselves.
  await notifyOnce({
    userId, kind: "card_updated", dedupeKey: `card_updated:${si.id}`,
    inApp: {
      title: "Your payment card was updated",
      message: `Final Pass Down support saved a new card on your account${card!.last4 ? ` (ending ${card!.last4})` : ""}. If you didn't ask for this, contact us.`,
      type: "info", actionUrl: "/dashboard?page=storage-usage",
    },
  });
  return card;
}
