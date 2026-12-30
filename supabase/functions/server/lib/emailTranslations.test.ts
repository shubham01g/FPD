// deno test --no-config --allow-read --allow-env supabase/functions/server/lib/emailTranslations.test.ts
//
// Renders every email a member, contact or partner can get, in every wording
// it has, in every language, and fails when one sentence has no translation. A
// new email or a changed sentence therefore needs its line in emailEs.ts,
// emailZh.ts… before it can ship. PRINT_EMAILS=zh prints the text of each.
import * as E from "./email.ts";
import { REVIEW_REASON_TEXT } from "./didit.ts";
import { esDate } from "./emailEs.ts";
import { zhDate } from "./emailZh.ts";
import { viDate } from "./emailVi.ts";

type Msg = Omit<E.EmailMessage, "to">;
const link = "https://finalpassdown.com/x";
const name = "Ana Ruiz", other = "Luis O'Brien";
const until = "Fri, 08 Jan 2027 12:00:00 GMT", date = "January 15, 2027";
const each = <A, B>(xs: readonly A[], f: (x: A) => B) => xs.map(f);
const TYPES = ["legacy", "guardian"] as const;

/** The review texts live next to the code that sends them; read them from there. */
const src = (rel: string) => Deno.readTextFileSync(new URL(rel, import.meta.url)).replace(/\r\n/g, "\n");
const quoted = (code: string) => [...code.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(m[0]) as string);
const decision = /export function notifyIdentityDecision[\s\S]*?\n}/.exec(src("./identity.ts"))![0];
const FOR_WHAT = quoted(/const forWhat =[\s\S]*?;\n/.exec(decision)![0]).filter((s) => /^(for|on) /.test(s));
const DETAILS = [...quoted(/const detail =[\s\S]*?;\n/.exec(decision)![0]).filter((s) => / /.test(s)), REVIEW_REASON_TEXT.document_not_accepted];
const SCOPE = quoted(/export const WAIVER_SCOPE = \[[\s\S]*?\]/.exec(src("../routes/conciergePortal.ts"))![0]);

const ALL: Msg[] = [
  E.otpEmail("482910", 10),
  E.vaultResetEmail({ link, minutes: 30 }),
  ...each([true, false], (approved) => E.reviewDecisionEmail(approved
    ? { name, heading: "Your ID was verified", mailbox: E.MAILBOX.verify, category: "id_decision", lead: `Your identity check as a contact for ${other} on Final Pass Down was approved.`, next: "Nothing else is needed from you right now." }
    : { name, heading: "Your ID could not be verified", mailbox: E.MAILBOX.verify, category: "id_decision", lead: `We couldn't verify the ID you submitted as a contact for ${other} on Final Pass Down.`, detail: "Foto borrosa", next: `Reply to this email or write to ${E.MAILBOX.verify} to try again.` })),
  ...each([true, false], (moreDocs) => E.claimLinkEmail({ claimantName: name, deceasedName: other, claimRef: "CLM-1042", link, expires: date, note: "Falta el acta.\nGracias.", moreDocs })),
  ...each([true, false], (needsAccept) => E.accessLiveEmail({ contactName: name, ownerName: other, link, needsAccept, until: date })),
  ...TYPES.flatMap((type) => [
    E.contactInviteEmail({ contactName: name, ownerName: other, type, acceptLink: link, declineLink: link, days: 7, idDays: 7 }),
    ...each([{ accepted: true, verified: true }, { accepted: true, idRequired: false }, { accepted: true }, { accepted: false }, { accepted: false, withdrew: true }],
      (o) => E.contactResponseEmail({ ownerName: other, contactName: name, contactEmail: "ana@example.com", type, when: "Dec 16, 2026", idDays: 7, link, ...o })),
    E.contactVerifiedEmail({ ownerName: "", contactName: name, type, link }),
    E.contactExpiredEmail({ ownerName: other, contactName: name, type, idDays: 7, link }),
    ...each([{ daysLeft: 1, accepted: true }, { daysLeft: 2, accepted: false }], (o) => E.contactIdReminderEmail({ contactName: name, ownerName: other, type, link, ...o })),
  ]),
  ...["video", "voice", "letter"].flatMap((medium) => each([true, false], (afterPassing) =>
    E.lovedOneMessageEmail({ senderName: other, recipientName: afterPassing ? name : "", title: afterPassing ? "Open when you miss me" : "", medium, link, days: 30, afterPassing }))),
  ...each([1, 12], (count) => E.receiptPackageEmail({ ownerName: other, ownerEmail: "l@example.com", period: "November 2026", count, total: "$1,284.50", images: count > 1 ? [{ label: "2026-11-03 · Home Depot · $12.00", url: link }] : [], linkDays: 7, csvAttached: count > 1 })),
  ...each(["Kp7x-Mq2v", null], (tempPassword) => E.partnerWelcomeEmail({ contactName: name, organization: "Greenfield Law", tier: 1, rate: 10, link, loginEmail: "r@example.com", tempPassword })),
  ...each([true, false], (waived) => E.partnerInviteEmail({ organization: "Greenfield Law", note: "Hola, Rebecca.", link, waived })),
  E.whiteLabelInviteEmail({ packageName: "Professional", link }),
  ...each(["your Legacy Archive plan", "Disaster Recovery Protection"], (productName) => E.paymentFailedEmail({ productName, amount: "$24.99", manageUrl: link })),
  E.overageDeclinedEmail({ amount: "$4.20", manageUrl: link }),
  ...each(["Your Legacy Pro plan", "Your plan", "Disaster Recovery Protection"], (productName) => E.renewalReminderEmail({ productName, amount: "$249.90", date, manageUrl: link })),
  ...each([30, 7, 1] as const, (daysLeft) => E.lapseWarningEmail({ daysLeft, deleteOn: date, lockedOn: "December 1, 2026", reactivateUrl: link })),
  ...(["scheduled", "moved", "cancelled"] as const).flatMap((kind) => each([["a video call", link], ["a phone call", null], ["an in-person visit", null]] as const, ([how, meetingUrl]) =>
    E.conciergeSessionEmail({ kind, name, specialist: other, how, when: until.replace("GMT", "UTC"), minutes: 30, meetingUrl, phone: how === "a phone call", replyTo: "s@example.com" }))),
  E.conciergeMessageEmail({ name, title: "Your documents are uploaded", message: "Hi Ana,\n\nHave a look & tell me.", specialist: other, replyTo: "s@example.com" }),
  E.waiverRequestEmail({ name, specialist: other, scope: SCOPE.join("; "), link, days: 14 }),
  ...each(["identity_needed", "opened", "closed"] as const, (kind) => E.recoveryAccessEmail({ kind, name, until: kind === "opened" ? until : undefined, link })),
  E.recoveryAccessEmail({ kind: "opened", name, link }),
  E.recoveryOpenEmail({ name, until, link }),
  ...FOR_WHAT.flatMap((forWhat) => DETAILS.flatMap((detail) => each(["approved", "declined"] as const, (d) => E.identityDecisionEmail({ decision: d, name, forWhat, detail, link })))),
  ...each([1, 2], (n) => E.reminderDigestEmail({ name, link, lines: ['Mon, Jan 4 (today): Pay "rent" & co', "Tue, Jan 5 (tomorrow): Visa expires"].slice(0, n), translated: {
    es: ["lunes, 4 de enero (hoy): Pay «rent»", "martes, 5 de enero (mañana): vence el documento «Visa»"].slice(0, n), zh: ["1月4日周一（今天）：Pay “rent”", "1月5日周二（明天）：证件“Visa”到期"].slice(0, n),
    vi: ["Thứ Hai, ngày 4 tháng 1 (hôm nay): Pay “rent”", "Thứ Ba, ngày 5 tháng 1 (ngày mai): giấy tờ hết hạn: Visa"].slice(0, n) } })),
  E.storageAlertEmail({ name, percent: 92, usedGb: "4.6", limitGb: "5", link }),
  E.announcementEmail({ name: "", title: "Winter hours", message: "We are open." }),
  ...each([true, false], (approved) => E.claimDecisionEmail({ approved, name, ownerName: other, reason: "No se puede leer." })),
  E.claimStartedOwnerEmail({ name, contactName: other }),
];

for (const code of E.EMAIL_LANGUAGE_CODES) Deno.test(`every email has a "${code}" version of every sentence`, () => {
  const missing = new Set<string>();
  for (const m of ALL) {
    const list: string[] = [];
    const out = E.emailIn(code, { to: "a@example.com", ...m }, false, list);
    for (const s of list) missing.add(`${m.category}: ${s}`);
    if (out && Deno.env.get("PRINT_EMAILS") === code) console.log(`\n=== ${m.category}\n${out.subject}\n\n${out.text}`);
  }
  if (missing.size) throw new Error(`No "${code}" translation:\n  ${[...missing].join("\n  ")}`);
});

Deno.test("this test covers every email that isn't for our own team", () => {
  if (FOR_WHAT.length < 4 || DETAILS.length < 5 || SCOPE.length < 3) throw new Error("The review texts moved; update this test.");
  const built = new Set([...src("./email.ts").matchAll(/^Object\.assign\(EMAIL_CATALOG, \{([\s\S]*?)^\}/gm)].flatMap((m) => [...m[1].matchAll(/^ {2}(\w+):/gm)].map((x) => x[1])));
  for (const k of Object.keys(E.EMAIL_CATALOG)) if (E.EMAIL_CATALOG[k].note !== "This email is sent for several events. {{message_html}} holds each event's own wording and {{button_html}} its button; edit the words around them.") built.add(k);
  const covered = new Set(ALL.map((m) => m.category));
  // claim_decision: replaced by claim_approved / claim_declined.
  const gaps = [...built].filter((k) => !covered.has(k) && !E.STAFF_EMAILS.has(k) && k !== "claim_decision");
  if (gaps.length) throw new Error(`Add to ALL: ${gaps.join(", ")}`);
});

const plain = (m: Msg, both = false, code: E.EmailLanguageCode = "es") => E.emailIn(code, { to: "a@example.com", ...m }, both)!;
const has = (s: string, ...parts: string[]) => { for (const p of parts) if (!s.includes(p)) throw new Error(`"${p}" isn't in:\n${s}`); };

Deno.test("people's own words and names are left alone", () => {
  const m = plain(E.conciergeMessageEmail({ name: "Reason", title: "Keep my vault", message: 'Add "documents" <now>', specialist: "Open <b>", replyTo: "s@example.com" }));
  has(m.subject, "Keep my vault");
  has(m.text, "Estimado/a Reason:", 'Add "documents" <now>', "Enviado por Open <b>,");
  has(plain(E.lovedOneMessageEmail({ senderName: other, recipientName: "", title: "A message for you", medium: "letter", link, days: 30, afterPassing: true })).text, "A message for you", "preparó una carta");
});

Deno.test("dates, links and buttons survive", () => {
  const m = plain(E.recoveryAccessEmail({ kind: "opened", name, until, link }));
  has(m.html, `href="${link}"`, ">Abrir mi bóveda</a>", "viernes, 8 de enero de 2027 a las 12:00 UTC", "¿Tiene preguntas?");
  if (/Questions|Dear|Open/.test(m.text + m.html.replace(/<[^>]+>/g, ""))) throw new Error("English left");
  if (esDate("soon") !== null || esDate("Dec 16, 2026") !== "16 de diciembre de 2026") throw new Error("esDate");
});

Deno.test("the same in Chinese: names, dates, links and nothing left in English", () => {
  const m = plain(E.recoveryAccessEmail({ kind: "opened", name, until, link }), false, "zh");
  has(m.html, `href="${link}"`, ">打开我的保险库</a>", "2027年1月8日周五 12:00（UTC）", "有疑问？");
  if (/Questions|Dear|Open/.test(m.text + m.html.replace(/<[^>]+>/g, ""))) throw new Error("English left");
  has(plain(E.conciergeMessageEmail({ name: "Reason", title: "Keep my vault", message: 'Add "documents" <now>', specialist: "Open <b>", replyTo: "s@example.com" }), false, "zh").text, "尊敬的 Reason：", 'Add "documents" <now>', "专员 Open <b> 发送");
  has(plain(E.contactInviteEmail({ contactName: name, ownerName: other, type: "legacy", acceptLink: link, declineLink: link, days: 7, idDays: 7 }), true, "zh").text, "English version below.", "是，我接受", "Yes, I accept");
  if (zhDate("soon") !== null || zhDate("Dec 16, 2026") !== "2026年12月16日" || zhDate("Mon, Jan 4") !== "1月4日周一") throw new Error("zhDate");
});

Deno.test("the same in Vietnamese: names, dates, links and nothing left in English", () => {
  const m = plain(E.recoveryAccessEmail({ kind: "opened", name, until, link }), false, "vi");
  has(m.html, `href="${link}"`, ">Mở kho của tôi</a>", "đến Thứ Sáu, ngày 8 tháng 1 năm 2027 lúc 12:00 UTC", "Có câu hỏi?");
  if (/Questions|Dear|Open/.test(m.text + m.html.replace(/<[^>]+>/g, ""))) throw new Error("English left");
  has(plain(E.conciergeMessageEmail({ name: "Reason", title: "Keep my vault", message: 'Add "documents" <now>', specialist: "Open <b>", replyTo: "s@example.com" }), false, "vi").text, "Kính gửi Reason,", 'Add "documents" <now>', "Do Open <b>, chuyên viên");
  has(plain(E.contactInviteEmail({ contactName: name, ownerName: other, type: "legacy", acceptLink: link, declineLink: link, days: 7, idDays: 7 }), true, "vi").text, "English version below.", "Có, tôi chấp nhận", "Yes, I accept");
  if (viDate("soon") !== null || viDate("Dec 16, 2026") !== "ngày 16 tháng 12 năm 2026" || viDate("Mon, Jan 4") !== "Thứ Hai, ngày 4 tháng 1") throw new Error("viDate");
});

Deno.test("someone without an account gets both languages", () => {
  const m = plain(E.contactInviteEmail({ contactName: name, ownerName: other, type: "legacy", acceptLink: link, declineLink: link, days: 7, idDays: 7 }), true);
  has(m.subject, "le nombró su Contacto de Legado", " / ", "named you as their Legacy Contact");
  has(m.text, "English version below.", "Sí, acepto", "Yes, I accept");
  has(m.html, "¿Tiene preguntas?", "Questions?");
});

Deno.test("an edited template that has no Spanish stays whole, in English", () => {
  const m = E.applyTemplateRow({ to: "a@example.com", ...E.storageAlertEmail({ name, percent: 92, usedGb: "4.6", limitGb: "5", link }) }, { subject: "{{subject}}", html: "<p>Dear {{name}},</p><p>Our new wording.</p>" });
  if (E.emailIn("es", m) !== null) throw new Error("half translated");
});
