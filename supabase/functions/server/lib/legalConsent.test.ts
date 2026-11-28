// deno test --no-config supabase/functions/server/lib/legalConsent.test.ts
import {
  acceptsEveryBox,
  LEGAL_CHECKBOX_IDS,
  LEGAL_CONSENT_VERSION,
  legalAgreementText,
  onboardingDisclosure,
} from "./legalConsent.ts";

function ok(cond: unknown, label: string) {
  if (!cond) throw new Error(label);
}

Deno.test("five pillars and five uniquely named checkboxes, on the current version", () => {
  const d = onboardingDisclosure();
  ok(/^\d{4}-\d{2}-\d{2}$/.test(LEGAL_CONSENT_VERSION), "version is a date");
  ok(d.version === LEGAL_CONSENT_VERSION, "disclosure carries the version");
  ok(d.pillars.length === 5, "5 pillars");
  ok(d.pillars.map((p) => p.n).join() === "1,2,3,4,5", "pillars numbered 1-5");
  ok(d.checkboxes.length === 5, "5 checkboxes");
  ok(new Set(LEGAL_CHECKBOX_IDS).size === 5, "checkbox ids unique");
  for (const x of [...d.pillars, ...d.checkboxes]) ok(x.title.trim() && x.text.trim(), `non-empty: ${x.title}`);
});

Deno.test("only every box, and nothing else, counts as accepted", () => {
  ok(acceptsEveryBox([...LEGAL_CHECKBOX_IDS]), "all five");
  ok(acceptsEveryBox([...LEGAL_CHECKBOX_IDS].reverse()), "any order");
  ok(acceptsEveryBox([...LEGAL_CHECKBOX_IDS, LEGAL_CHECKBOX_IDS[0]]), "duplicates ignored");
  ok(!acceptsEveryBox(LEGAL_CHECKBOX_IDS.slice(0, 4)), "four is not enough");
  ok(!acceptsEveryBox([...LEGAL_CHECKBOX_IDS.slice(0, 4), "something_else"]), "unknown id refused");
  ok(!acceptsEveryBox([...LEGAL_CHECKBOX_IDS, "extra"]), "extra id refused");
  for (const bad of [undefined, null, "terms_privacy_arbitration", {}, [1, 2, 3, 4, 5]]) {
    ok(!acceptsEveryBox(bad), `refused ${JSON.stringify(bad)}`);
  }
});

Deno.test("stored agreement text holds every pillar and checkbox word for word", () => {
  const d = onboardingDisclosure();
  const text = legalAgreementText(d);
  ok(text.includes(LEGAL_CONSENT_VERSION), "version");
  for (const p of d.pillars) ok(text.includes(p.title) && text.includes(p.text), `pillar ${p.n}`);
  for (const c of d.checkboxes) ok(text.includes(`[x] ${c.title}`) && text.includes(c.text), `checkbox ${c.id}`);
});
