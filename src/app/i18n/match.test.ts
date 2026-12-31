/* Run: npm run test:i18n (node --test; Node 22.18+ runs TypeScript directly). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createTranslator, pluralsIn } from "./match.ts";

const t = createTranslator("es", {
  "Save": "Guardar", "Keep your files": "Guarde sus archivos", "Legacy Contacts": "Contactos de Legado", "Will": "Testamento", "active": "activo",
  "Expires {0}": "Vence el {0}", "{0} files": "{0} archivos", "{0} of {1} done": "Listos {0} de {1}",
  "Delete {0}?": "¿Eliminar {0}?", "Delete {0} files?": "¿Eliminar {0} archivos?", "{0} · {1}": "{0} · {1}", "Status: {0}": "Estado: {0}",
});

test("exact text, keeping the spaces around it", () => {
  assert.equal(t("Save"), "Guardar");
  assert.equal(t("  Save "), " Guardar ");
  assert.equal(t("Something else"), null);
});
test("labels the code upper- or lower-cases, and signs around a label", () => {
  assert.equal(t("LEGACY CONTACTS"), "CONTACTOS DE LEGADO");
  assert.equal(t("legacy contacts"), "contactos de Legado");
  assert.equal(t("Save →"), "Guardar →");
  assert.equal(t("6. Keep your files"), "6. Guarde sus archivos"); // not "{0} files"
  assert.equal(t("Legacy Contacts:"), "Contactos de Legado:");
});
test("values are kept, the most specific wording wins, and known values are translated too", () => {
  assert.equal(t("12 files"), "12 archivos");
  assert.equal(t("3 of 8 done"), "Listos 3 de 8");
  assert.equal(t("Delete Lease 2024.pdf?"), "¿Eliminar Lease 2024.pdf?");
  assert.equal(t("Delete 3 files?"), "¿Eliminar 3 archivos?");
  assert.equal(t("Status: active"), "Estado: activo");
});
test("a person's name is never read as a word", () => {
  assert.equal(t("Will"), null);
  assert.equal(t("Delete Will?"), "¿Eliminar Will?");
});
test("what a member wrote is not half-translated", () => {
  const caps = createTranslator("es", { "SERVICE": "SERVICIO", "Order of {0}": "Orden de {0}" });
  assert.equal(caps("Order of service"), "Orden de servicio"); // was "Orden de sERVICIO"
  assert.equal(caps("SERVICE"), "SERVICIO");
  const w = createTranslator("es", { "Open {0}": "Abrir {0}", "Calendar": "Calendario", "{0} of {1}": "{0} de {1}", "{0} added": "{0} agregado", "{0} plan": "Plan {0}", "Hi {0},": "Hola, {0}:" });
  for (const s of ["Open house", "Open House Friday", "Photo of Grandma", "Money we added"]) assert.equal(w(s, true), null);
  assert.equal(w("Foundation plan", true), "Plan Foundation");
  assert.equal(w("Hi Will,", true), "Hola, Will:");
  assert.equal(w("Retirement plan", true), null);
  assert.equal(w("Open Calendar", true), "Abrir Calendario");
  assert.equal(w("3 of 8", true), "3 de 8");
  assert.equal(w("Lease.pdf added"), "Lease.pdf agregado"); // a pop-up message
});
test("dates are written the local way", () => {
  assert.equal(t("Expires May 1, 2027"), "Vence el 1 may 2027");
  assert.equal(t("December 30, 2026"), "30 de diciembre de 2026");
  assert.equal(t("Feb 29"), "29 feb");
  assert.equal(t("March"), "marzo");
});
test("the form of a word follows the number, in languages with any number of forms", () => {
  const es = createTranslator("es", { "Found {0} files in {1}": "Se {0, plural, one {encontró} other {encontraron}} {0} {0, plural, one {archivo} other {archivos}} en {1}" });
  assert.equal(es("Found 1 files in Photos"), "Se encontró 1 archivo en Photos");
  assert.equal(es("Found 3 files in Photos"), "Se encontraron 3 archivos en Photos");
  assert.equal(es("Found 1,200 files in Photos"), "Se encontraron 1,200 archivos en Photos");
  const pl = createTranslator("pl", { "{0} files": "{0} {0, plural, one {plik} few {pliki} many {plików} other {pliku}}" });
  assert.deepEqual([1, 3, 5, 22].map((n) => pl(`${n} files`)), ["1 plik", "3 pliki", "5 plików", "22 pliki"]);
});
test("one English word with two translations, told apart by its place", () => {
  const es = createTranslator("es", { "Approved": "Aprobado", "Approved@@claim": "Aprobada" });
  assert.equal(es("Approved"), "Aprobado");
  assert.equal(es("Approved", false, "claim"), "Aprobada");
  assert.equal(es("APPROVED", false, "claim"), "APROBADA");
  assert.equal(es("Approved", false, "elsewhere"), "Aprobado");
});
test("an ending the code adds is translated and keeps its space; the longest wording wins", () => {
  const es = createTranslator("es", { "It must be done{0}, or it is cancelled.": "Debe completarse{0} o se cancela.", "by {0}": "antes del {0}", "Welcome, {0}": "Hola, {0}", "{0}. Choose a plan": "{0}. Elija un plan", "Welcome, {0}. Choose a plan": "Hola, {0}. Elija un plan" });
  assert.equal(es("It must be done by May 1, 2027, or it is cancelled."), "Debe completarse antes del 1 may 2027 o se cancela.");
  assert.equal(es("Welcome, Ann. Choose a plan"), "Hola, Ann. Elija un plan");
});
test("Vietnamese: months written out, the 24-hour clock, lower case inside a sentence", () => {
  const vi = createTranslator("vi", { "Expires {0}": "Hết hạn {0}", "Due every year on {0} {1}": "Đến hạn hằng năm vào ngày {1} {0}", "every {0}": "mỗi {0}", "Your plan": "Gói của quý vị" });
  assert.equal(vi("Expires Jul 18, 2027"), "Hết hạn 18 tháng 7, 2027");
  assert.equal(vi("Fri, Jan 8, 2027 at 3:05 PM"), "Thứ Sáu, 8 tháng 1, 2027, 15:05");
  assert.equal(vi("12:30 AM"), "00:30");
  assert.equal(vi("WEDNESDAY, DECEMBER 30"), "THỨ TƯ, 30 THÁNG 12");
  assert.equal(vi("Nov 29 – Dec 5"), "29 tháng 11 – 5 tháng 12");
  assert.equal(vi("Jul 2027"), "tháng 7 năm 2027");
  assert.equal(vi("Due every year on July 15th"), "Đến hạn hằng năm vào ngày 15 tháng 7");
  assert.equal(vi("YOUR PLAN"), "GÓI CỦA QUÝ VỊ");
});

test("Chinese: dates, times, signs and no spaces between its characters", () => {
  const zh = createTranslator("zh", { "Expires {0}": "{0}到期", "{0} — Agenda": "{0} — 日程", "Your": "您的", "Vault": "保险库", "will be able to download": "可以下载", "{0} accepted": "{0} 已接受", "It ends{0}.": "它将{0}结束。", "by {0}": "在 {0} 之前" });
  assert.equal(zh("Expires May 1, 2027"), "2027年5月1日到期");
  assert.equal(zh("Fri, Jan 8, 2027 at 3:05 PM"), "2027年1月8日周五 15:05");
  assert.equal(zh("12:30 AM"), "00:30");
  assert.equal(zh("WEDNESDAY, DECEMBER 30"), "12月30日周三");
  assert.equal(zh("JUL 18, 2027"), "2027年7月18日");
  assert.equal(zh("Nov 29 – Dec 5"), "11月29日 – 12月5日");
  assert.equal(zh("December 2026 — Agenda"), "2026年12月 — 日程");
  assert.equal(zh("Vault:"), "保险库：");
  assert.equal(zh(" will be able to download "), "可以下载"); // between two bold words
  assert.equal(zh("Ann accepted"), "Ann 已接受");
  assert.equal(zh("It ends by May 1, 2027."), "它将在 2027年5月1日之前结束。");
  assert.equal(zh("."), "。");
  assert.equal(t("."), null);
  assert.equal(t("3:00 PM"), null);
});
test("numbers, symbols and very long text are left alone", () => {
  for (const s of ["", " ", "$24.99", "42%", "•", "x".repeat(4001)]) assert.equal(t(s), null);
});

/* Every language file. */
const dir = join(dirname(fileURLToPath(import.meta.url)), "lang");
for (const f of readdirSync(dir)) test(`${f}: values used are values given, and nothing is empty`, () => {
  const bad: string[] = [];
  for (const [en, out] of Object.entries(JSON.parse(readFileSync(join(dir, f), "utf8")) as Record<string, string>)) {
    if (!out.trim() || (out.match(/\{\d+\}/g) ?? []).some((v) => !en.includes(v))) bad.push(`${en} → ${out}`);
  }
  assert.deepEqual(bad, []);
});
for (const f of readdirSync(dir)) {
  const dict = JSON.parse(readFileSync(join(dir, f), "utf8")) as Record<string, string>, lang = f.replace(".json", "");
  test(`${f}: every plural has the forms the language needs`, () => {
    const need = lang === "es" ? ["one", "other"] : new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
    const bad: string[] = [];
    for (const [en, out] of Object.entries(dict)) {
      const p = pluralsIn(out);
      if ((out.match(/, plural,/g) ?? []).length !== p.length) bad.push(`not readable: ${en} → ${out}`);
      for (const { value, forms } of p) if (!en.includes(`{${value}}`) || need.some((c) => !(c in forms))) bad.push(`${en} → ${out}`);
      if (/\p{L}\((s|es|as|os|n|a|en|ones)\)/u.test(out)) bad.push(`"(s)" instead of a plural: ${en} → ${out}`);
    }
    assert.deepEqual(bad, []);
  });
  test(`${f}: every sentence finds its own translation, not a looser one`, () => {
    const tr = createTranslator(lang, dict), bad: string[] = [];
    const only = (en: string) => createTranslator(lang, { [en]: dict[en] });
    for (const en of Object.keys(dict)) {
      if (!/\{\d+\}/.test(en) || en.includes("@@")) continue;
      const s = en.replace(/\{(\d+)\}/g, (_, n) => ["Zoraida", "41", "Quintero", "87", "Ibarra", "53"][Number(n) % 6]);
      const want = only(en)(s), got = tr(s);
      if (want !== null && got !== want) bad.push(`${s}\n     want ${want}\n     got  ${got}`);
    }
    assert.deepEqual(bad, []);
  });
}
/* The server writes these; the wording lives in lib/contactInvites.ts and
   routes/stripeWebhook.ts, so npm run i18n:check does not see them. */
test("notices from the server read as whole Spanish sentences", () => {
  const es = createTranslator("es", JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "lang/es.json"), "utf8")));
  const CASES: [string, string][] = [
    ["Ann Lee accepted your invitation", "Ann Lee aceptó su invitación"],
    ["Ann Lee accepted your invitation to be your Guardian Contact.", "Ann Lee aceptó su invitación para ser su Contacto Guardián."],
    ["Ann Lee accepted your invitation to be your Legacy Contact. They verified their identity with Didit first, so they are now verified.", "Ann Lee aceptó su invitación para ser su Contacto de Legado. Primero verificó su identidad con Didit, así que ya está verificado."],
    ["Ann Lee accepted your invitation to be your Legacy Contact. They have 7 days to verify their identity.", "Ann Lee aceptó su invitación para ser su Contacto de Legado. Tiene 7 días para verificar su identidad."],
    ["Ann Lee withdrew from your invitation to be your Legacy Contact. You can name someone else or send the invitation again.", "Ann Lee se retiró de su invitación para ser su Contacto de Legado. Puede nombrar a otra persona o volver a enviar la invitación."],
    ["Ann Lee is verified", "Identidad verificada: Ann Lee"],
    ["Invitation to Ann Lee cancelled", "Invitación a Ann Lee cancelada"],
    ["Your Foundation plan renews on January 18, 2028 for $95.90.", "Su plan Foundation se renueva el 18 de enero de 2028 por $95.90."],
    ["We couldn't charge your card for your Foundation plan. Please update it.", "No pudimos cobrar su plan Foundation a su tarjeta. Actualícela."],
    ["We couldn't charge your card for Disaster Recovery Protection. Please update it.", "No pudimos cobrar Protección de Recuperación ante Desastres a su tarjeta. Actualícela."],
    ["Stops at 1 GB", "Se detiene en 1 GB"],
    ["$19.99/mo · Renews Jul 18, 2027", "$19.99/mes · Se renueva el 18 jul 2027"],
    ["Nov 29 – Dec 5", "29 nov – 5 dic"],
    ["Updated 3 weeks ago", "Actualizado: hace 3 semanas"],
  ];
  for (const [en, want] of CASES) assert.equal(es(en, true), want);
  assert.equal(es("Stops at the lake", true), null); // a member's own words
});
test("notices from the server read as whole Chinese sentences", () => {
  const zh = createTranslator("zh", JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "lang/zh.json"), "utf8")));
  const CASES: [string, string][] = [
    ["Ann Lee accepted your invitation", "Ann Lee 接受了您的邀请"],
    ["Ann Lee accepted your invitation to be your Guardian Contact.", "Ann Lee 接受了您的邀请，将担任您的守护联系人。"],
    ["Ann Lee accepted your invitation to be your Legacy Contact. They have 7 days to verify their identity.", "Ann Lee 接受了您的邀请，将担任您的传承联系人。对方有 7 天时间验证身份。"],
    ["Ann Lee is verified", "Ann Lee 已通过验证"],
    ["Invitation to Ann Lee cancelled", "给 Ann Lee 的邀请已取消"],
    ["Your Foundation plan renews on January 18, 2028 for $95.90.", "您的 Foundation 套餐将于 2028年1月18日续订，费用为 $95.90。"],
    ["Nov 29 – Dec 5", "11月29日 – 12月5日"],
    ["Updated 3 weeks ago", "更新于 3 周前"],
  ];
  for (const [en, want] of CASES) assert.equal(zh(en, true), want);
  assert.equal(zh("Stops at the lake", true), null); // a member's own words
});
