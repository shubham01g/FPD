// deno test --no-config supabase/functions/server/lib/contactLink.test.ts
import { maskEmail, sameEmail } from "./contactLink.ts";
import { sectionsFor, SECTIONS } from "./accessSections.ts";

function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: expected ${e}, got ${a}`);
}

Deno.test("an invitation belongs to the address it was sent to", () => {
  eq(sameEmail("Jane@Mail.com ", "jane@mail.com"), true, "case and spaces");
  eq(sameEmail("jane@mail.com", "john@mail.com"), false, "someone else");
  eq(sameEmail(null, null), false, "no address never matches");
  eq(sameEmail("", ""), false, "blank never matches");
  eq(maskEmail("jane@mail.com"), "j***@mail.com", "mask");
  eq(maskEmail(null), null, "nothing to mask");
});

Deno.test("shared folders: one topic per tab, unique keys, same access as before", () => {
  eq(new Set(SECTIONS.map((s) => s.key)).size, SECTIONS.length, "keys are unique");
  const tables = (f: string) => [...new Set(sectionsFor("guardian", [f]).flatMap((s) => s.tables.map((t) => t.table)))].sort();
  eq(tables("legal"), ["final_wishes", "funeral_plans", "wills_trusts"], "legal");
  eq(tables("taxes"), ["financial_records", "receipts"], "taxes");
  eq(tables("utilities"), ["subscription_tracker", "utilities"], "utilities");
  eq(tables("digital"), ["digital_assets", "password_vault"], "digital");
  eq(tables("ids"), ["id_keeper_records", "job_history"], "ids");
  eq(tables("warranties"), ["collectibles", "warranties", "weapons", "weapons_locker"], "warranties");
  eq(tables("places"), ["favorite_places", "travel_trips"], "places");
  const guardianTabs = sectionsFor("guardian", SECTIONS.flatMap((s) => s.folders)).map((s) => s.label);
  eq(guardianTabs.filter((l) => /&/.test(l)), [], "no joined names for a guardian");
});
