// /account/legal — the onboarding clickwrap (lib/legalConsent.ts).
//
//   GET  /status   → the disclosure (current wording) and whether this member
//                    has accepted it.
//   POST /consent  { version, accepted: string[] } → records acceptance.
//
// The dashboard stays closed until the current version is accepted
// (App.tsx → UserRoute). Every one of the five boxes must be ticked; the
// server checks that too, not just the page.
//
// Written with the service role; members can only read their own rows
// (migration 20261126130001_legal_consents.sql).
import { Hono } from "npm:hono";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { clientIp } from "../lib/platformSettings.ts";
import {
  acceptsEveryBox,
  LEGAL_CHECKBOX_IDS,
  LEGAL_CONSENT_VERSION,
  legalAgreementText,
  onboardingDisclosure,
} from "../lib/legalConsent.ts";
import type { AuthedUser } from "../middleware/userAuth.ts";

const legal = new Hono();

legal.get("/status", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const { data, error } = await adminClient()
    .from("legal_consents")
    .select("accepted_at")
    .eq("user_id", user.id)
    .eq("version", LEGAL_CONSENT_VERSION)
    .maybeSingle();
  if (error) {
    console.error("legal status: legal_consents read failed", error);
    return c.json({ error: "Could not load the agreement right now" }, 500);
  }
  return c.json({
    consented: !!data,
    acceptedAt: data?.accepted_at ?? null,
    disclosure: onboardingDisclosure(),
  });
});

legal.post("/consent", async (c) => {
  const user = c.get("user" as never) as AuthedUser;
  const body = await c.req.json().catch(() => ({})) as { version?: unknown; accepted?: unknown };
  // The page must have shown the current wording; an outdated page is asked to reload.
  if (body.version !== LEGAL_CONSENT_VERSION) {
    return c.json({ error: "The agreement has been updated. Reload the page to read the current version.", code: "consent_outdated" }, 409);
  }
  if (!acceptsEveryBox(body.accepted)) {
    return c.json({ error: "Please tick every box to continue.", code: "consent_incomplete" }, 400);
  }
  const { error } = await adminClient().from("legal_consents").upsert(
    {
      user_id: user.id,
      version: LEGAL_CONSENT_VERSION,
      agreement_text: legalAgreementText(onboardingDisclosure()),
      accepted_items: [...LEGAL_CHECKBOX_IDS],
      ip_address: clientIp(c.req.header("x-forwarded-for")),
      user_agent: (c.req.header("user-agent") ?? "").slice(0, 500) || null,
    },
    // Accepting twice keeps the first acceptance, not the latest click.
    { onConflict: "user_id,version", ignoreDuplicates: true },
  );
  if (error) {
    console.error("legal consent: insert failed", error);
    return c.json({ error: "We couldn't save your agreement. Please try again." }, 500);
  }
  return c.json({ consented: true, version: LEGAL_CONSENT_VERSION });
});

export default legal;
