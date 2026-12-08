// deno test --no-config supabase/functions/server/lib/complianceLogs.test.ts
import {
  COMPLIANCE_LOG_IDS,
  COMPLIANCE_LOGS,
  complianceLog,
  onboardingCheckboxTitles,
  pageParams,
  searchTerm,
} from "./complianceLogs.ts";
import { LEGAL_CHECKBOX_IDS, LEGAL_CONSENT_VERSION } from "./legalConsent.ts";

function ok(cond: unknown, label: string) {
  if (!cond) throw new Error(label);
}

Deno.test("five logs, each naming its table, owner, time and IP columns among what it returns", () => {
  ok(COMPLIANCE_LOG_IDS.join() === "onboarding,vital_clone,plaid,billing,waivers", "log ids in tab order");
  for (const id of COMPLIANCE_LOG_IDS) {
    const l = COMPLIANCE_LOGS[id];
    const cols = l.columns.split(",").map((s) => s.trim());
    for (const need of ["id", l.userColumn, l.timeColumn, l.ipColumn]) ok(cols.includes(need), `${id} returns ${need}`);
    ok(!cols.includes("signature_data"), `${id} never returns a signature image`);
  }
  ok(COMPLIANCE_LOGS.onboarding.table === "legal_consents", "onboarding reads legal_consents");
  ok(COMPLIANCE_LOGS.onboarding.currentVersion === LEGAL_CONSENT_VERSION, "onboarding carries the current version");
  ok(COMPLIANCE_LOGS.plaid.table === "plaid_consents", "plaid reads plaid_consents");
  ok(COMPLIANCE_LOGS.waivers.onlyEq?.join() === "status,signed", "waivers lists signed ones only");
});

Deno.test("only known log ids resolve", () => {
  ok(complianceLog("billing")?.table === "billing_consents", "billing");
  ok(complianceLog("users") === null, "other tables refused");
  ok(complianceLog("toString") === null, "prototype keys refused");
  ok(complianceLog("") === null, "empty refused");
});

Deno.test("every onboarding checkbox has a title for the admin view", () => {
  const t = onboardingCheckboxTitles();
  ok(LEGAL_CHECKBOX_IDS.every((id) => typeof t[id] === "string" && t[id].length > 0), "all five titled");
});

Deno.test("paging is clamped", () => {
  ok(JSON.stringify(pageParams(undefined, undefined)) === JSON.stringify({ page: 1, pageSize: 50, from: 0, to: 49 }), "defaults");
  const p = pageParams("3", "100");
  ok(p.from === 200 && p.to === 299, "page 3 of 100");
  ok(pageParams("-4", "9999").page === 1 && pageParams("-4", "9999").pageSize === 200, "clamped");
  ok(pageParams("abc", "0").pageSize === 50, "junk falls back");
});

Deno.test("search text can't add filters of its own", () => {
  ok(searchTerm("jane@example.com") === "jane@example.com", "email kept");
  ok(searchTerm("203.0.113.7") === "203.0.113.7", "IPv4 kept");
  ok(searchTerm("2001:db8::1") === "2001:db8::1", "IPv6 kept");
  ok(searchTerm("O'Brien") === "O'Brien", "names kept");
  const evil = searchTerm("a),user_id.not.is.null,(b%_*\\\"");
  ok(!/[,()%_*\\"]/.test(evil), `syntax stripped: ${evil}`);
  ok(searchTerm(undefined) === "" && searchTerm("   ") === "", "empty");
  ok(searchTerm("x".repeat(300)).length === 100, "capped");
});
