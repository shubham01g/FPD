// deno test --no-config --allow-read --allow-env supabase/functions/server/lib/emailCatalog.test.ts
//
// Admin → Email Templates must list every email the platform sends, each
// with real wording (client list 12-19, item 22: "many are empty and some
// are duplicates"). This checks:
//   • every template key the email builders use has a catalog entry and a
//     seeded email_templates row (unless it was removed by a later migration)
//   • every catalog entry renders, uses its own variables, and isn't the
//     bare generic notice
import { EMAIL_CATALOG, standardEmail } from "./email.ts";

const here = new URL(".", import.meta.url);
const read = (rel: string) => Deno.readTextFileSync(new URL(rel, here));

// Generic-notice keys nothing sends any more; an edited row of theirs is kept.
const LEGACY_NOTICE = new Set(["identity-verification", "concierge_session", "disaster-recovery", "concierge-staff"]);
// Variables that only steer the wording (or pick the footer mailbox) and are never shown as text.
const LOGIC_ONLY: Record<string, string[]> = { legacy_claim: ["deceased_name", "more_docs"], retention_lapse_warning: ["days_left"], "*": ["mailbox"] };

/** Template keys the builders in email.ts pass to build(). */
function builtKeys(): Set<string> {
  const src = read("./email.ts");
  const keys = new Set<string>();
  for (const m of src.matchAll(/build\(\s*"([a-z0-9_-]+)"/g)) keys.add(m[1]);
  // build(cond ? "a" : "b", …) and keys chosen in a const before build(key, …)
  for (const m of src.matchAll(/(?:build\(|const key = )([^;]*?)(?:,\s*\{|;)/g)) {
    for (const k of m[1].matchAll(/"([a-z0-9_]+)"/g)) if (k[1] in EMAIL_CATALOG) keys.add(k[1]);
  }
  keys.delete("test");
  return keys;
}

/** email_templates ids after every migration has run (inserts minus deletes). */
function seededRows(): Set<string> {
  const dir = new URL("../../../migrations/", here);
  const files = [...Deno.readDirSync(dir)].map((e) => e.name).filter((n) => n.endsWith(".sql")).sort();
  const rows = new Set<string>();
  for (const f of files) {
    const sql = Deno.readTextFileSync(new URL(f, dir));
    for (const block of sql.matchAll(/INSERT INTO public\.email_templates[\s\S]*?;/g)) {
      for (const m of block[0].matchAll(/^\s*\(\s*'([a-z0-9_-]+)'/gm)) rows.add(m[1]);
    }
    for (const del of sql.matchAll(/DELETE FROM public\.email_templates[\s\S]*?id IN \(([^)]*)\)/g)) {
      for (const m of del[1].matchAll(/'([a-z0-9_-]+)'/g)) rows.delete(m[1]);
    }
  }
  return rows;
}

Deno.test("every email the builders send is in the catalog and has a row", () => {
  const rows = seededRows();
  const missing: string[] = [];
  for (const k of builtKeys()) {
    if (!(k in EMAIL_CATALOG)) missing.push(`${k}: no catalog entry`);
    else if (!rows.has(k)) missing.push(`${k}: no email_templates row`);
  }
  if (missing.length) throw new Error(`Email Templates would miss:\n  ${missing.join("\n  ")}`);
});

Deno.test("every catalog entry has real wording and uses its variables", () => {
  const problems: string[] = [];
  for (const [key, entry] of Object.entries(EMAIL_CATALOG)) {
    const std = standardEmail(key);
    if (!std) { problems.push(`${key}: does not render`); continue; }
    if (/undefined/.test(std.subject + std.body + std.preview)) problems.push(`${key}: renders "undefined"`);
    if (LEGACY_NOTICE.has(key)) continue;
    if (std.body.includes("{{message_html}}") && std.body.includes("{{button_html}}")) problems.push(`${key}: still the bare notice`);
    const text = std.subject + std.body;
    for (const v of entry.vars) if (![...(LOGIC_ONLY[key] ?? []), ...LOGIC_ONLY["*"]].includes(v) && !text.includes(`{{${v}}}`)) problems.push(`${key}: variable {{${v}}} is never used`);
  }
  if (problems.length) throw new Error(problems.join("\n"));
});

Deno.test("no route sends the generic notice (it would show as an empty template)", () => {
  const found: string[] = [];
  for (const dir of ["../routes/", "./", "./billing/"]) {
    for (const f of Deno.readDirSync(new URL(dir, here))) {
      if (!f.name.endsWith(".ts") || f.name.endsWith(".test.ts") || f.name === "email.ts") continue;
      // verification.ts: the manual ID review, which has no screen any more (item 20).
      if (/\b(noticeEmail|reviewDecisionEmail)\(/.test(read(dir + f.name)) && f.name !== "verification.ts") found.push(f.name);
    }
  }
  if (found.length) throw new Error(`Give these emails their own builder in email.ts: ${found.join(", ")}`);
});

Deno.test("no catalogued email is listed twice under the same name", () => {
  const sql = [...Deno.readDirSync(new URL("../../../migrations/", here))].length; // migrations exist
  if (!sql) throw new Error("no migrations found");
  const rows = seededRows();
  for (const gone of ["concierge_session", "concierge-staff", "disaster-recovery", "id_decision", "identity-verification", "claim_decision"]) {
    if (rows.has(gone)) throw new Error(`${gone} should have been removed`);
  }
});
