/* Run: npm run test:i18n (node --test; Node 22.18+ runs TypeScript directly). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createTranslator } from "./match.ts";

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
  ];
  for (const [en, want] of CASES) assert.equal(es(en, true), want);
  assert.equal(es("Stops at the lake", true), null); // a member's own words
});
