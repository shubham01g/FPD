/* Carlos — the member and homepage help guide.

   A fixed set of written answers, picked by keyword. It is not an AI model,
   it never reads the member's account, and it never makes anything up: every
   answer below was written from the code of the screen it describes.

   Rules for editing:
   - Every sidebar page in Layout.tsx (navGroups) needs a topic in PAGE_TOPICS,
     and a plain question about it must reach that topic. guides.test.ts fails
     otherwise, so a new page can't ship without Carlos knowing it.
   - Prices are never typed in. Write a {TOKEN} and fillTokens() puts in the
     live value from /public/plans and /public/platform (or neutral wording
     until it loads).
   - Menu paths use the sidebar's own group and page names.

   Pure TypeScript (no React, no imports) so node --test can load it. */

export interface GuideContext {
  /** The plans on sale, from /public/plans. */
  plans?: GuidePlan[] | null;
  feeAmount?: number | null;
  feeMonths?: number | null;
  wgSetup?: number | null;
  wgSession?: number | null;
  partnerFee?: number | null;
  drMonthly?: number | null;
  drYearly?: number | null;
  supportEmail?: string | null;
  /** Languages switched on besides English ("es"); none = English only. */
  languages?: string[];
}

export interface GuidePlan { name: string; price_monthly: number; price_annual: number; storage_gb: number; max_contacts: number; overage_rate: number; pass_days?: number | null }

/** "English or Spanish", in the guide's own language. */
const languageNames = (codes: string[], lang: string) => {
  const names = ["en", ...codes].map((c) => new Intl.DisplayNames(lang, { type: "language" }).of(c) ?? c);
  // "Tiếng Anh" is written "tiếng Anh" inside a sentence.
  return new Intl.ListFormat(lang, { type: "disjunction" }).format(lang === "vi" ? names.map((n) => n.replace(/^T/, "t")) : names);
};

/** The answer about languages while only English is switched on. */
export const ENGLISH_ONLY = "Final Pass Down is in **English** only for now.";

/** The words around live values, and the answers that are not a topic. */
export interface GuideWords {
  lang: string;
  fee: string; feeMonths: (n: number) => string; feeMonthsUnknown: string;
  wgSetup: string; wgSession: (price: string) => string; wgSessionUnknown: string;
  partnerFee: (price: string) => string; partnerFeeUnknown: string;
  drPrice: (monthly: string, yearly: string) => string; drPriceUnknown: string;
  tableHead: string[]; unlimited: string; perYear: string;
  once: (price: string, days: number) => string; stopsAt: (size: string) => string;
  plansTitle: string; plansAfter: string;
  notFound: (question: string) => string;
}

/** The guide in another language: carlosGuide.es.ts, joshGuide.es.ts. */
export interface GuidePack {
  words: GuideWords;
  topics: Record<string, string>;
  /** Tried first; the English rules follow, so either language finds the answer. */
  rules: [RegExp, string][];
  suggestions: string[];
}

const EN_WORDS: GuideWords = {
  lang: "en",
  fee: "a one-time fee (the amount is on that page)",
  feeMonths: (n) => `${n} months`, feeMonthsUnknown: "the period shown on that page",
  wgSetup: "a one-time setup fee",
  wgSession: (p) => `${p} per 30-minute block`, wgSessionUnknown: "a charge per 30-minute block",
  partnerFee: (p) => `a ${p} one-time setup fee`, partnerFeeUnknown: "a one-time setup fee",
  drPrice: (m, y) => `${m} a month, or ${y} a year`, drPriceUnknown: "a monthly or yearly price (shown on that page)",
  tableHead: ["Plan", "Monthly", "Yearly", "Storage", "Contacts", "Overage"],
  unlimited: "Unlimited", perYear: "/yr",
  once: (p, days) => `${p} once for ${days} days (no renewal, then choose a plan)`, stopsAt: (s) => `Stops at ${s}`,
  plansTitle: "Final Pass Down plans:",
  plansAfter: `Every plan includes every feature; plans differ in storage and how many contacts you can add. There is no free plan.\n\nChange plan in **Billing & Earn → Usage & Billing**. Upgrades apply right away (prorated); downgrades start when your current period ends.`,
  notFound: (q) => `I don't have an answer for "${q}" in my guide.\n\nTry asking about:\n• A section by name (e.g. "How does the File Cabinet work?")\n• A task (e.g. "How do I add a legacy contact?")\n• Plans, storage or cancelling\n• What happens to my vault after I pass\n\nFor anything about your own account, email **{SUPPORT}** and a person will answer.`,
};

const usd = (v: number) =>
  `$${v.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** Replace {TOKENS} with live values, or with wording that needs no number. */
export function fillTokens(text: string, ctx: GuideContext = {}, w: GuideWords = EN_WORDS): string {
  const has = (v: number | null | undefined): v is number => typeof v === "number" && v > 0;
  const map: Record<string, string> = {
    FEE: has(ctx.feeAmount) ? `**${usd(ctx.feeAmount)}**` : w.fee,
    FEE_MONTHS: has(ctx.feeMonths) ? w.feeMonths(ctx.feeMonths) : w.feeMonthsUnknown,
    WG_SETUP: has(ctx.wgSetup) ? usd(ctx.wgSetup) : w.wgSetup,
    WG_SESSION: has(ctx.wgSession) ? w.wgSession(usd(ctx.wgSession)) : w.wgSessionUnknown,
    PARTNER_FEE: has(ctx.partnerFee) ? w.partnerFee(usd(ctx.partnerFee)) : w.partnerFeeUnknown,
    DR_PRICE: has(ctx.drMonthly) && has(ctx.drYearly)
      ? w.drPrice(usd(ctx.drMonthly), usd(ctx.drYearly))
      : w.drPriceUnknown,
    LANGUAGES: languageNames(ctx.languages ?? [], w.lang),
    SUPPORT: ctx.supportEmail || "support@finalpassdown.com",
  };
  return text.replace(/\{([A-Z_]+)\}/g, (m, k: string) => map[k] ?? m);
}

/** The plans on sale as a table. Starter (pass_days) is paid once and never renews. */
function plansTable(plans: GuidePlan[], w: GuideWords): string {
  const gb = (n: number) => (n >= 1024 ? `${n / 1024} TB` : `${n} GB`);
  const price = (n: number) => `$${Number(n).toFixed(2)}`;
  const rows = plans.map((p) => [
    p.name,
    p.pass_days ? w.once(price(p.price_monthly), p.pass_days) : price(p.price_monthly),
    p.pass_days ? "—" : price(p.price_annual) + w.perYear,
    gb(p.storage_gb),
    p.max_contacts < 0 ? w.unlimited : p.max_contacts,
    p.pass_days ? w.stopsAt(gb(p.storage_gb)) : `${price(p.overage_rate)}/GB`,
  ]);
  return [w.tableHead, w.tableHead.map(() => "------"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");
}

/** Accents are dropped, so "póliza" and "poliza", "đổi gói" and "doi goi" reach the same rule. */
export function findTopic(query: string, rules: [RegExp, string][], pack?: GuidePack | null): string | null {
  const q = query.toLowerCase();
  if (pack) {
    const plain = q.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
    for (const [pattern, key] of pack.rules) if (pattern.test(plain)) return key;
  }
  for (const [pattern, key] of rules) if (pattern.test(q)) return key;
  return null;
}

/* ═══════════════════════════════════════════════════════════════════
   ANSWERS
═══════════════════════════════════════════════════════════════════ */
export const CARLOS_TOPICS: Record<string, string> = {

  // ── Getting around ─────────────────────────────────────────────────
  "navigate": `Here's every section in the left sidebar, in its groups:\n\n**Overview**\n• Dashboard · Ask Carlos · Legacy Contacts · Guardian Contacts\n\n**Digital File Cabinet**\n• File Cabinet · Reminders · Calendar\n\n**Wishes & Trusts**\n• Final Wishes · Wills and Living Trusts\n\n**Life Records**\n• Medical Info · Financial Records · Insurance Policies · Receipts & Expenses · Assets & Property · Utilities\n• Family & Memories · Pet Records · Messages to Loved Ones · Digital Diary · Job History\n• ID Keeper · Warranties · Travel Planner · Favorite Places\n\n**Family Life**\n• Daycare Information · Kids' Activities\n\n**People & Contacts**\n• Family & Friends\n\n**Security & Account**\n• Password Manager · Auto Pay & Subs · Activate Legacy Access · Disaster Protection\n\n**Billing & Earn**\n• Account & Profile · Usage & Billing · Affiliate Program · White Glove Service · Vital Clone\n\nAt the bottom of the sidebar: **Legacy Vault Export** (your own full copy as one ZIP).\n\nOn a phone, tap the menu button at the top left to open the sidebar. Ask me about any of these by name.`,

  "getting started": `The **Getting started** guide is on your **Dashboard**. It lists 8 setup steps in order:\n\n1. Complete your profile (name and phone)\n2. Turn on two-factor sign-in\n3. Add a legacy contact\n4. Assign a guardian\n5. Add your will or trust\n6. Add your financial records\n7. Save your digital accounts\n8. Record your final wishes\n\nEach step ticks off by itself once it's done, and its button takes you to the right page. **Hide guide** folds it into a small bar; **Show guide** opens it again. The guide goes away once every step is done.\n\n**Take the tour:** press the **?** button at the top of the Dashboard for a one-minute tour of the main sections. You can replay it any time.`,

  "dashboard": `The **Dashboard** is your home page. It shows:\n\n• **Getting started**: the setup steps you still have to do\n• **Legacy Documents, Legacy Contacts, Storage Used and Referral Earnings** at the top\n• **How complete your vault is**: a checklist of will or trust, legacy contact, financial records, final wishes, guardian assigned and digital assets, so you can see what's still missing\n• **Shortcuts**: Add document, Add contact, Check storage, Refer & earn\n\nOpen it any time from **Overview → Dashboard**.`,

  // ── Digital File Cabinet ───────────────────────────────────────────
  "file cabinet": `The **File Cabinet** is your document library. It has 23 built-in folders:\n\nLegal Documents · Financial Records · Medical Records · Tax Records · Property & Real Estate · Vehicles · Utilities & Services · Insurance Policies · Pet Records · Personal Letters & Messages · Photo Albums · Video Messages · Keepsakes & Collectibles · Digital Assets · Awards & Achievements · Goals & Life Plans · Weapons Locker · Firearms Registry · Warranties · IDs & Licensing · Daycare & Childcare · Favorite Places · **Secret Vault**\n\nMost folders have ready-made sub-folders (for example Legal Documents → Wills & Trusts, Power of Attorney, Property Deeds…). You can also make your **own folders with sub-folders**: **New Custom Folder**. Folders you made can be renamed or deleted (the built-in folders stay).\n\n**To update or remove a file:** open it and use **Replace** (upload the new version; the old one is removed once the new one is stored) or **Delete**.\n\n**To add a file:** open a folder → Upload, drag and drop, or Scan with your camera.\n**From other sections:** documents you attach on pages like Financial Records or Warranties are filed in the matching folder automatically.\n\nFiles are encrypted at rest (AES-256) and only reach you through private, short-lived links. Find it at **Digital File Cabinet → File Cabinet**.`,

  "secret vault": `The **Secret Vault** is the last folder in the File Cabinet. It's locked with a **PIN** you create the first time you open it, and it asks for that PIN every time.\n\nUse it for documents you want kept apart from everything else. The Secret Vault is **never shared** — not with Guardian Contacts, and not in the Legacy Vault Export your legacy contacts receive.\n\nOpen it from **Digital File Cabinet → File Cabinet → Secret Vault**.`,

  "legacy vault": `Your **Legacy Vault** is everything your legacy contacts will receive: documents in every File Cabinet folder plus your records from the other sections.\n\n**Your legacy contacts can open it only when both are true:**\n1. A legacy claim has been **approved** by Final Pass Down after reviewing confirmation of passing, and\n2. The **Activate Legacy Access fee** has been paid (by you now, or by them later).\n\nThen each legacy contact signs in with their own Final Pass Down login and opens it from their **Shared with me** page, with downloads allowed for {FEE_MONTHS}.\n\nNot included: your **Secret Vault**. Password Manager entries stay encrypted with your vault passphrase.\n\nYour own full copy (one ZIP) is the **Legacy Vault Export** button at the bottom of the sidebar. The fee and the two conditions are at **Security & Account → Activate Legacy Access**.`,

  "organize": `**Reminders** has two parts:\n\n• **Reminders** — reminders for wills, policies, checkups and more, with a due date and notes. Each shows Overdue, Due soon, Upcoming or Done\n• **Occasions** — birthdays, anniversaries and holidays, with a heads-up every year\n\nYou get a reminder email on the due date, and occasions up to 7 days before. Everything also shows in your **Calendar**.\n\nYour own folders are in the **File Cabinet** (**New Custom Folder**).\n\nFind it at **Digital File Cabinet → Reminders**.`,

  "calendar": `The **Calendar** puts the dates from your vault in one place: bills and auto-pay dates, birthdays and occasions, reminders, warranty end dates, ID expiry dates, trips and appointments.\n\nAt the top: events this month, auto-pay scheduled, what needs attention, and the next 6 months. You can filter by category.\n\nThe calendar is **read-only by design**. To change a date, edit it in the section it comes from (for example Auto Pay & Subs or Warranties).\n\nFind it at **Digital File Cabinet → Calendar**.`,

  "reminders": `**Reminder emails** — Final Pass Down emails you before the dates in your vault:\n\n• **Reminders** (the Reminders page) — on the due date\n• **Occasions** (birthdays, anniversaries) — up to 7 days before, every year\n• **Auto Pay & Subs renewals** — up to 3 days before\n• **Warranties** — up to 30 days before they end\n• **ID Keeper** — up to 60 days before an ID expires\n\nSeveral items due together arrive in one email. Every date also shows in your **Calendar**.\n\nTurn the emails off with **Email Notifications** in **Account & Profile → Notifications**.`,

  // ── Wishes & Trusts ────────────────────────────────────────────────
  "final wishes": `**Final Wishes** has 2 tabs:\n\n1. **Family Wishes** — specific bequests (who gets which item or asset) and written instructions to your family\n2. **Funeral Planning** — service type, location, music, readings, flowers, special requests and an obituary draft\n\nFind it at **Wishes & Trusts → Final Wishes**.`,

  "wills": `**Wills and Living Trusts** keeps a record of each legal document you've signed with an attorney:\n\n**Document types:** Last Will & Testament, Living Will / Advance Directive, Durable Power of Attorney, Healthcare Power of Attorney, Revocable Living Trust, Irrevocable Trust and more.\n\n**Each record:** attorney name, date signed, last reviewed, where the original is kept, and whether it's Current or Outdated. You can scan or upload a copy, which is filed in **File Cabinet → Legal Documents**.\n\nFinal Pass Down stores your documents; it doesn't give legal advice or replace your attorney.\n\nFind it at **Wishes & Trusts → Wills and Living Trusts**.`,

  // ── Life Records ───────────────────────────────────────────────────
  "medical": `**Medical Info** has 4 tabs:\n\n• **Emergency Info** — blood type, allergies, active conditions, DNR status, organ donor choice, advance directive, primary physician, preferred hospital and your insurance card\n• **Allergies** — each allergy with severity (Mild / Moderate / Severe / Anaphylactic), symptoms and medication\n• **Medications** — prescriptions with prescriber, dosage, refills and pharmacy\n• **Medical Records** — upload or scan lab results, test reports, discharge papers and other medical paperwork (also filed in **File Cabinet → Medical Records**)\n\nTap **Upload Medical Records** at the top of the page to add files. Find it at **Life Records → Medical Info**.`,

  "financial": `**Financial Records** has 6 tabs:\n\n• **Personal** — bank accounts\n• **Investments** — brokerage, IRAs and funds, with institution, holdings and beneficiary\n• **Retirement** — 401(k), IRA, pension and Social Security, with balance and beneficiary\n• **Debts & Loans** — credit cards, mortgages, car and student loans, lines of credit: what is owed, the payment and the lender\n• **Business** — business entities with EIN, bank, revenue and accountant\n• **Tax Records** — yearly filings with preparer, result and where the documents are. Tax-deductible receipts from Receipts & Expenses are totalled here\n\nDocuments you attach are filed in the matching File Cabinet folder automatically.\n\nWhen it is switched on for your account, you can also **connect your bank** (optional) to fill these tabs in for you. Ask me "connect my bank".\n\nFind it at **Life Records → Financial Records**. Insurance has its own page: **Life Records → Insurance Policies**.`,

  "insurance": `**Insurance Policies** has its own page for life, health, home, auto and umbrella policies: the carrier, policy number, coverage, premium and beneficiaries, plus the policy documents (filed in **File Cabinet → Insurance Policies**).\n\nYour health insurance **card** goes in **ID Keeper** (or Medical Info → Emergency Info).\n\nFind it at **Life Records → Insurance Policies**.`,

  "plaid": `**Connect your bank** is optional. You can always type your accounts in by hand instead.\n\nWhen it is switched on, a **Connect bank** card appears at the top of the Personal, Investments, Retirement, Debts & Loans and Business tabs in **Financial Records** (a bank connected from **Business** puts its accounts on that tab):\n\n• You sign in to your bank inside **Plaid**'s secure window. Final Pass Down never sees your bank password\n• Your accounts are added for you: bank, account name and type, last 4 digits, balance and the owner names on file. Transactions, full account numbers and addresses are not saved\n• Balances are saved as of the day you connect. Press **Refresh balances** (once a day) to update them\n• If the bank asks you to sign in again, press **Reconnect**\n• **Disconnect** any time, and choose to keep the accounts as your own records or delete them\n\nLinked accounts show **Linked via Plaid** with the balance date, and your legacy contacts see them like the rest of your records. When an account is marked deceased, the bank connection ends and the last saved balances stay.`,

  "receipts": `**Receipts & Expenses** turns receipts into a tidy record:\n\n• **Scan or upload** a receipt. It reads the merchant, amount, date and category for you (check each field before saving)\n• Receipts are filed in **month folders** (for example "March 2026")\n• Mark a receipt **Tax deductible** with a tax year. It's counted in that year's total under **Financial Records → Tax Records**\n• **Send to your CPA:** enter their email and they receive a CSV (date, merchant, amount, category, tax year, deductible) plus private links to each receipt image, valid for 7 days. Their replies come straight to you\n\nFind it at **Life Records → Receipts & Expenses**.`,

  "assets": `**Assets & Property** has 6 tabs:\n\n• **Vehicles** — make, model, VIN, title, insurance, registration, value and photo\n• **Real Estate** — properties with photo, mortgage, deed, size and lot\n• **Digital Assets** — crypto, social media, domains and online accounts, and how to reach them\n• **Firearms** — make, model, serial, registration, storage and transfer instructions, with photo\n• **Weapons Locker** — knives, swords and other non-firearm weapons, with photo\n• **Collectibles & Keepsakes** — cards, watches, art, jewelry and heirlooms, with condition, value and who should get it\n\nFind it at **Life Records → Assets & Property**. Utility accounts have their own **Utilities** page.`,

  "utilities": `**Utilities** keeps your household service accounts: service type (electricity, gas, internet, water/sewer, trash, HOA…), provider, account number, phone, website, whether autopay is on, and the average monthly cost.\n\nFind it at **Life Records → Utilities**. Subscriptions and other recurring charges go in **Security & Account → Auto Pay & Subs**.`,

  "memories": `**Family & Memories** has 6 tabs:\n\n• **Photo Memories** — photos with date, description and tags\n• **Video Memories** — home videos, with when and where they were filmed\n• **Audio Memories** — stories, life advice, family history or songs recorded in your own voice\n• **Kids & Family** — your children's details, school and notes\n• **Goals** — life goals with status (Soon / In Progress / Achieved), dates, steps and a picture\n• **Awards** — achievements, military service and recognitions\n\nKeepsakes are under **Assets & Property → Collectibles & Keepsakes**, and messages to be delivered later are in **Messages to Loved Ones**.\n\nFind it at **Life Records → Family & Memories**.`,

  "pet": `**Pet Records** gives each pet a full record in 11 parts:\n1. Photos and videos (up to 10)\n2. Emergency pet caretaker (name and phone, add several)\n3. Long-term pet provider (name and phone, add several)\n4. Special care instructions\n5. Favorites (toy, bedding, treats)\n6. Travel instructions\n7. Medications (dose, how often, notes)\n8. About your pet (name, birthday, gender, breed, colour, documents)\n9. Health info (medical history, vaccinations with dates)\n10. Vet info (name, phone, email)\n11. Feeding (food, time of day, amount, where the food is)\n\nAdd one at **Life Records → Pet Records → Add Pet Record**. The people who'll care for your pets go in each pet's **Emergency pet caretaker** and **Long-term pet provider** parts.`,

  "messages": `**Messages to Loved Ones** lets you leave a **letter, voice note or video** for a specific person.\n\n**When it's delivered:**\n• After your passing — once it's confirmed and legacy access is activated\n• On a date you choose\n• Every year on their birthday\n• Every year on an anniversary\n\nA message starts as a **Draft**. **Sealing** it locks it so it reads exactly as you left it; only sealed messages are delivered. The recipient gets an email with a private link to read or play it (valid 30 days).\n\nFind it at **Life Records → Messages to Loved Ones**.`,

  "diary": `The **Digital Diary** holds written, audio and video entries, with a date, mood and tags, and search.\n\n**Privacy, per entry:** **Private** (only you) or **Shared with legacy contacts**.\n\nTo record, click Open Camera or Microphone and allow access when the browser asks.\n\nFind it at **Life Records → Digital Diary**.`,

  "job": `**Job History** keeps your employment record: employer, title, type (full-time, part-time, contract, freelance…), location, dates, salary, supervisor and phone, reason for leaving, achievements, notes and documents (W-2s, offer letters).\n\nClick **Add Position**, and tick "This is my current position" for your current job.\n\nFind it at **Life Records → Job History**.`,

  "id keeper": `**ID Keeper** stores your identification: Government ID, Insurance, Professional and Military.\n\nIt supports 18 ID types, including driver's license, passport, Social Security card, birth certificate, military ID, Medicare and health, dental or vision insurance cards, work and student IDs, Global Entry / TSA PreCheck, green card, voter registration and professional licenses.\n\nEach card shows a **masked number** (tap the eye to reveal it), issue and expiry dates and an expiry warning. You get an email up to 60 days before an ID expires.\n\nFind it at **Life Records → ID Keeper**.`,

  "warranties": `**Warranties** tracks product warranties so nothing runs out unnoticed.\n\n**Status:** Active · Expiring in X days (under 90) · Expired · Lifetime\n\n**Each warranty:** product photo, brand, model, serial number, purchase details, warranty type, provider contact, end date, what's covered, how to make a claim, notes and documents. Receipts and warranty cards you attach are filed in **File Cabinet → Warranties**. You get an email up to 30 days before one ends.\n\nFind it at **Life Records → Warranties**.`,

  "travel": `The **Travel Planner** logs every trip, past and future: cover photo, destination, dates, who went, where you stayed (with confirmation number), transport, budget against actual cost, highlights, notes and documents (tickets, itineraries, passport copies).\n\n**Status:** Planned · Completed · Cancelled. At the top: total trips, completed, planned and countries visited.\n\nFind it at **Life Records → Travel Planner**.`,

  "favorite places": `**Favorite Places** records the places that matter to you: restaurants, coffee shops, parks, beaches, museums, family homes, vacation spots and more.\n\n**Each place:** name, address, phone, website, your favorite thing there, why it's special to you, how often you go, tags, a photo and a 1–5 star rating.\n\nFind it at **Life Records → Favorite Places**.`,

  // ── Family Life ────────────────────────────────────────────────────
  "daycare": `**Daycare Information** keeps each child's childcare record in three tabs:\n\n• **Facility Info** — director, teacher, hours, tuition, autopay, emergency contact and address\n• **Authorized Pickups** — who may collect the child, and whether their ID was checked\n• **Documents** — enrollment agreement, immunization records and forms\n\nAlso: drop-off and pickup times, days attended, allergies on file (with EpiPen details) and notes.\n\nFind it at **Family Life → Daycare Information**.`,

  "kids": `**Kids' Activities** tracks every activity for every child: type (soccer, dance, swimming, piano…), child, team or organisation, coach and phone, schedule, season dates, cost and due date, uniform or equipment, **transportation and pickup notes** (who drives, carpools), emergency contact and documents.\n\nUse the buttons at the top to filter by child.\n\nFind it at **Family Life → Kids' Activities**.`,

  // ── People & Contacts ──────────────────────────────────────────────
  "legacy contact": `**Legacy Contacts** get access to your vault only after your passing or incapacitation is confirmed.\n\n**Order:** Legacy Contact #1 is the primary and is contacted first. #2 is the contingent and steps in if #1 can't. #3 and later are further backups, in order.\n\n**Invite:** adding one emails them an invitation to create their own free login linked to your account (contacts don't buy a plan).\n\n**What's always required to release access:** official end-of-life or incapacitation documents (death certificate, coroner's or police report, or medical documents).\n**Extra checks you can add:** a preset security word, a security question, a government photo ID, a notarized affidavit, an attorney's certification, a published obituary, or a hospital or hospice record.\n\n**ID check:** the contact verifies with Didit, our identity partner: a photo ID and a short live selfie, right after opening your invitation. When they make a claim later, a selfie on the claim page is enough. Someone who already verified with us only takes the selfie each time.\n\nAdd them at **Overview → Legacy Contacts**. How many you can add depends on your plan.`,

  "guardian contact": `**Guardian Contacts** can **view** the folders you personally assign to them, while you're alive. They can never download files.\n\nGood for a spouse who may need to act if you're incapacitated, an attorney who needs to see legal documents now, or an adult child you want to keep informed.\n\n• View only, always\n• You choose exactly which folders they see\n• Access starts once they've accepted your invitation and been verified\n\nThey see it on their own **Shared with me** page. Add them at **Overview → Guardian Contacts** → Add Guardian Contact, then pick the folders.`,

  "emergency contact": `Final Pass Down doesn't have a separate Emergency Contacts page. Keep the people to call first in **People & Contacts → Family & Friends** (name, phone, email and relationship), and your medical emergency details in **Life Records → Medical Info → Emergency Info**.\n\nThe people who receive access to your vault are your **Legacy Contacts** and **Guardian Contacts** (**Overview**).`,

  "pet emergency contact": `The people who will care for your pets go in each pet's own record: open **Life Records → Pet Records**, then add them under **Emergency pet caretaker** and **Long-term pet provider** (name and phone, add several), along with the care instructions.`,

  "family friends": `**Family & Friends** is your personal contact book: name, email, phone, relationship and birthday, with starred favourites, for as many people as you like.\n\n**Groups:** make named, coloured groups (for example "Immediate Family"). **Add All** puts every contact in a new group.\n\n**Email a group:** click Blast Email on a group, write a subject and message, and everyone with an email address is BCC'd, so each person only sees themselves.\n\nFind it at **People & Contacts → Family & Friends**.`,

  "shared with me": `**Shared with me** is the page a Legacy or Guardian Contact uses, signed in with their own login. It lists each account that named them:\n\n• **Guardian:** once verified, the sections and documents of the folders the owner assigned. View only, no downloads.\n• **Legacy:** once the claim is approved and legacy access is activated, every section and document, with downloads, until access ends.\n\nEverything there is read-only. Fields the owner encrypted with their vault passphrase (like saved passwords) show as "Encrypted by the owner".\n\nYou get there from the invitation email the owner sends you.`,

  // ── Security & Account ─────────────────────────────────────────────
  "password": `The **Password Manager** stores your account logins: service, username or email, password (hidden until you show it), website, notes, importance, two-step details and documents.\n\n**Security:** passwords and security answers are encrypted **in your browser** with your **vault passphrase** before they're saved, so Final Pass Down can't read them.\n\n**Forgot the passphrase?** Use "Forgot your passphrase?" to get a one-time reset link by email (it works only while you're signed in). Resetting **erases your saved passwords**, because nobody can decrypt them.\n\nFind it at **Security & Account → Password Manager**.`,

  "autopay": `**Auto Pay & Subs** lists your subscriptions, utilities and other recurring charges, so your legacy contacts know what to cancel or transfer.\n\n**Each one:** cost, how often, payment method, account number, phone, website, next payment date, login details for your legacy contacts (encrypted with your vault passphrase), **step-by-step cancellation instructions**, and notes.\n\nAt the top: monthly cost, yearly cost, how many are on auto-pay, and the total. You get an email up to 3 days before a renewal, and every payment date shows in your Calendar.\n\nFind it at **Security & Account → Auto Pay & Subs**.`,

  "199": `The **Activate Legacy Access fee** is a one-time payment of {FEE} that lets your legacy contacts open and download your vault after your passing.\n\n**Two things must both be true:**\n1. The fee is paid, by you now or by your legacy contact later\n2. A legacy claim is approved by Final Pass Down after reviewing confirmation of passing\n\nAccess then stays open for {FEE_MONTHS}. Pay by card on Stripe's secure checkout from **Security & Account → Activate Legacy Access**. The fee is non-refundable once processed.`,

  "confirmation of passing": `**How legacy access is released:**\n\n1. Final Pass Down is told of the passing, and each legacy contact is emailed a private **claim link**\n2. The legacy contact opens it and uploads the documents\n3. Final Pass Down reviews them and **approves** or rejects the claim\n4. Once the claim is approved **and** the Activate Legacy Access fee is paid, the vault opens for verified legacy contacts\n\n**Accepted documents:** death certificate, coroner's or police report, hospital or hospice record, funeral home letter, published obituary, probate filing, or another credible official record. If the death certificate hasn't arrived yet, the claim can go ahead, but the certificate must be sent within 30 days of access being granted.\n\nReview usually takes 2–3 business days. Paying the fee alone does not unlock access.`,

  "disaster": `**Disaster Protection** (Disaster Recovery) is an optional add-on for a crisis like a wildfire, storm, lost devices or a hacked account. It lets you download your **whole vault at once**.\n\n**How it works:**\n1. Add it on the Disaster Protection page: {DR_PRICE}, paid by card on Stripe (you need a paid plan)\n2. When you need it, ask Final Pass Down. An admin grants a **48-hour window**. You may be asked to confirm it's you first with a quick identity check (see "identity check"); the window then starts when the check passes\n3. The page unlocks on its own. Pick the file categories and build a bulk archive in your browser\n\nCancel the add-on any time in **Usage & Billing**; it stays active until the end of the period you've paid for.\n\nFind it at **Security & Account → Disaster Protection**.`,

  "identity check": `**Identity verification** confirms it's really you, through our provider **Didit**:\n\n• **First time:** a photo of a **passport, driving licence or national ID card**, plus a short live selfie (about 2 minutes)\n• **After that:** just a selfie, matched to your verified ID (about 30 seconds)\n• Health insurance, tax, Social Security and firearm cards can't be used, because they don't show your photo\n\n**When it's used:** before an Emergency Recovery window opens on **Disaster Protection**, and any time you choose to verify from **Account & Profile → Security & 2FA → Identity Verification** (doing it early means Emergency Recovery later only needs a selfie).\n\n**Your data:** Didit handles the ID images and face check. Final Pass Down keeps only the result (name, date of birth, document type and country, and a one-way fingerprint of the document number), never the images. It's erased when your account is deleted.\n\nIf a check goes to review, our team decides and emails you.`,

  "2fa": `**Two-step verification** adds a 6-digit code at sign-in. Choose one method:\n\n1. **SMS text message** — a code texted to your phone\n2. **Email OTP** — a code emailed to you (only as strong as your email account)\n3. **Authenticator app** — Google Authenticator, Authy and the like (the strongest)\n\n**To turn it on:** **Billing & Earn → Account & Profile → Security & 2FA**, pick a method, then enter the code you receive to confirm.\n\n**Encryption:** files are encrypted in transit (TLS) and at rest (AES-256). Password Manager and Auto Pay logins are also encrypted on your device with your vault passphrase (PBKDF2, 600,000 rounds), so Final Pass Down can't read them.`,

  "language": `**You can read the whole site in {LANGUAGES}.**\n\n• **On a computer:** use the language menu (the globe) at the top of the page\n• **On a phone:** open the menu; the language choice is inside it\n\nYour choice is saved on your account, so it follows you to other devices, and I answer in the same language. The emails we send you follow it too. What you type and upload is never changed. Legal documents, consent wording and exported files stay in English.`,

  "account": `**Account & Profile** has 4 tabs:\n\n• **Profile** — photo, name, email and phone\n• **Security & 2FA** — two-step verification and changing your password\n• **Encryption** — how your files and passwords are protected\n• **Notifications** — Email, Push and Storage Alerts (text-message notifications aren't available yet; texts are only used for sign-in codes)\n\n**Forgot your sign-in password?** Use "Forgot password" on the sign-in page to get a reset email.\n\nFind it at **Billing & Earn → Account & Profile**.`,

  "notifications": `The **bell** at the top of the portal shows your notifications: announcements from Final Pass Down and updates about your account. Open it to read them and mark them all read.\n\nTo get them on your phone or computer too, turn on **Push Notifications** in **Account & Profile → Notifications** and allow them when your browser asks.`,

  "install app": `Final Pass Down works on any phone, tablet or computer in the browser, with no app store needed.\n\n**To add it like an app:**\n• **Android / Chrome / Edge:** use the **Install app** button in the portal (or the browser's Install option)\n• **iPhone / iPad:** in Safari, tap Share → **Add to Home Screen**\n\nIt then opens from your home screen, dock or Start menu like any other app.`,

  // ── Billing & Earn ─────────────────────────────────────────────────
  "plans": `**Final Pass Down plans:**\n\n| Plan | Price | Storage | Contacts | Overage |\n|------|---------|---------|----------|---------|\n| Starter | $1.99 once, 14 days | 1 GB | 1 each | Stops at 1 GB |\n| Foundation | $9.99 | 50 GB | 3 each | $0.40/GB |\n| Legacy Archive | $24.99 | 250 GB | Unlimited | $0.40/GB |\n| Legacy Pro | $49.99 | 500 GB | Unlimited | $0.40/GB |\n| Legacy Vault | $129.99 | 1 TB | Unlimited | $0.40/GB |\n\n**Starter** is a one-time $1.99 for 14 days. It never renews. After 14 days the vault locks (nothing is deleted) until you choose a paid plan. Each account can buy Starter once.\n\n**Yearly billing** on the other plans costs about 20% less than paying monthly. Every plan includes every feature; plans differ in storage and how many contacts you can add. There is no free plan.\n\nChange plan in **Billing & Earn → Usage & Billing**. Upgrades apply right away (prorated); downgrades start when your current period ends. You pay by card on Stripe's secure checkout.`,

  "storage": `**Usage & Billing** shows what you use and what you pay.\n\n• **Storage:** your plan includes an allowance. Above it, storage is billed per GB at your plan's overage rate, measured as the peak each month and never more than the **monthly overage limit** you set. If you reach that limit, uploads pause until you raise the limit, free up space or move to a bigger plan (nothing extra is charged for what was paused)\n• **Alerts:** emails at 80%, 90% and 95% of your plan (switch them off under Storage Alerts in Account & Profile → Notifications)\n• **Your plan:** change plan, switch monthly/yearly, or **Cancel plan** (it stays active until the end of the period, then doesn't renew)\n• **Cards & invoices:** update your card and download invoices\n• **Add-ons:** Disaster Recovery Protection\n\nFind it at **Billing & Earn → Usage & Billing**.`,

  "cancel": `**To cancel your plan:** go to **Billing & Earn → Usage & Billing** and click **Cancel plan**. It stays active until the end of the period you've paid for, then it doesn't renew. You can change your mind before then ("Keep current plan").\n\n**Your data after cancelling** stays in your account, so you can come back and pick up where you left off.\n\n**To delete your account** and everything in it permanently, email {SUPPORT} and the team will do it for you.\n\n**Refunds:** only within 7 days of your first payment and only if the account was never used. See the full **Refund & Cancellation Policy** (link at the bottom of every page).`,

  "affiliate": `The **Affiliate Program** pays you for people you refer:\n\n| Tier | Active referrals | Commission | For |\n|------|-----------|------------|----------|\n| Tier 1 | Up to 24 | 10% | 12 months |\n| Tier 2 | 25–74 | 15% | 12 months |\n| Tier 3 | 75+ | 20% | 12 months |\n\nOnce your application is approved, your **referral link** is on your Affiliate page. When someone signs up through it, you earn your tier's rate on what they pay for their plan, for 12 months. Your tier rises automatically. Payouts are reviewed and sent by the Final Pass Down team.\n\nFind it at **Billing & Earn → Affiliate Program**.`,

  "partner": `**Business partnerships** are for estate attorneys, financial advisors, senior living centres, banks and credit unions, healthcare providers, funeral homes and similar businesses.\n\nPartners earn a **lifetime** commission on every account they refer, with no time limit: 10% (up to 50 accounts), 15% (51–100) and 20% (101+). Joining has {PARTNER_FEE}.\n\n**Affiliate or partner?** Affiliates (individuals) earn for 12 months per referral; partners (businesses) earn for the life of each account.\n\nApply from the **Partners** page on the website; existing partners sign in through the **Partner Portal** link at the bottom of the homepage.`,

  "white label": `**White Label** lets an organisation run the whole Final Pass Down platform under its own brand: its own domain, logo, colours and emails.\n\nThe packages, user limits and prices are on the **White Label** page of the website and update live. Paying the setup fee by card starts provisioning, and the Final Pass Down team connects your custom domain.\n\nApply from the **White Label** page on the website.`,

  "white glove": `**White Glove Service** is for anyone who'd rather have a person set things up with them.\n\n**How it works:**\n1. Request it at **Billing & Earn → White Glove Service** and pay the setup fee\n2. A specialist calls you within 1 business day and books sessions (by phone, video or in person). Each booking is emailed to you with a calendar invite\n3. You sign a short **authorization waiver** so your specialist can work in your account. They can also send you a secure link to upload documents\n\n**Price:** {WG_SETUP} to start, then {WG_SESSION} of session time (any time used in a block counts as the whole block). Sessions are charged to your card on file.`,

  "vital clone": `**Vital Clone** is a partner app that turns your recordings and memories into an AI clone your family can talk to.\n\n**How it works:**\n1. Open **Billing & Earn → Vital Clone**\n2. The first time, agree to share your name and email with Vital Clone (their Terms and Privacy Policy apply)\n3. Click **Open Vital Clone**. It opens in a new tab and your Final Pass Down account signs you straight in, creating your Vital Clone account on the first visit\n\nVital Clone is a separate service run by Vital Clone, LLC, with its own plans and billing. It can't see your Final Pass Down vault. If the one-click sign-in doesn't work (for example your Vital Clone account has two-step verification on), use **Sign in to Vital Clone directly**.`,

  // ── Files ──────────────────────────────────────────────────────────
  "scan": `The **document scanner** is available wherever you can attach a document:\n\n1. Click **Scan**\n2. Your camera opens. Capture the page (or pick a file)\n3. Choose a style: Color, Grayscale, B&W or Document\n4. Name it and, where offered, choose the File Cabinet folder\n5. It's saved to your vault and attached to that record\n\nCamera blocked? Use the file option instead.`,

  "sync": `**Attachments reach your File Cabinet automatically.** There's no separate step:\n\n• A document you attach or scan on a section (Financial Records, Medical Info, Assets & Property, Wills and Living Trusts, Warranties, Daycare, Kids' Activities, Travel Planner and more) is saved to that record **and** filed in the matching File Cabinet folder\n• Those files show a badge with the section they came from\n• Deleting a record doesn't delete its files from the File Cabinet`,

  // ── Homepage visitors ──────────────────────────────────────────────
  "signup": `**Getting started:**\n\n1. Click **Get Started** on the homepage and create your account (a few optional questions help us improve the product)\n2. Confirm your email\n3. Read and accept the five **legal acknowledgements** (once). Each box unlocks after you scroll to the end\n4. **Choose your plan.** You pay by card on Stripe's secure checkout\n5. Start filling your vault. Good first steps: add a Legacy Contact, upload your will, and fill in Medical Info\n\nNeed help with any of it? See **White Glove Service**.`,

  "legal": `Final Pass Down's policies are linked at the bottom of every page:\n\n• **Terms of Service** (/terms)\n• **Privacy Policy** (/privacy)\n• **Refund & Cancellation Policy** (/refund-policy): a full refund only if you ask within 7 days of your first payment **and** the account was never used. Otherwise all charges are final\n• **Security & Trust** (/security)\n\nEvery member accepts five acknowledgements once before using the portal: the Terms, Privacy and arbitration; zero-knowledge encryption and keeping your own passphrase; that Final Pass Down isn't a law firm or fiduciary; diaries, voice and video recordings and media consent; and automated legacy delivery and the 7-day refund policy.`,

  "security": `**How your vault is protected:**\n\n• Files are encrypted **in transit** (TLS) and **at rest** (AES-256), and reach you only through private, short-lived links\n• **Password Manager** and **Auto Pay** logins are encrypted in your browser with your own vault passphrase, so Final Pass Down can't read them\n• The **Secret Vault** folder has its own PIN and is never shared\n• **Two-step verification** by text, email or authenticator app\n• Legacy contacts get nothing until a claim is approved; Guardian Contacts can only view folders you choose\n\nMore on the **Security & Trust** page (/security).`,

  "support": `To reach a person, email **{SUPPORT}**. The **Contact** section on the homepage also routes your message to the right team (sales, partnerships, affiliates or legacy claims).\n\nI'm a written guide, so I can't look at your account. For anything about your own account, billing or a claim, email support.`,

  // ── Default ────────────────────────────────────────────────────────
  "default": `I'm **Carlos**, Final Pass Down's built-in guide. I answer from a written guide to every section (I'm not a person, and I can't see your data).\n\nI can help with:\n\n• **Finding your way** — where any section is\n• **Contacts** — Legacy and Guardian contacts\n• **After you pass** — claims, the Activate Legacy Access fee, what your contacts receive\n• **Documents** — the File Cabinet, scanning, receipts, the Secret Vault\n• **Security** — two-step verification, encryption, the Password Manager\n• **Plans and billing** — prices, storage, cancelling\n• **Extras** — White Glove, Disaster Protection, Vital Clone, affiliates and partners\n\nType a question or tap a suggestion below.`,
};

/* ═══════════════════════════════════════════════════════════════════
   MATCHING — first rule that matches wins, so specific topics come first.
   Every key is a whole word (\b) so "Carlos" never reads as "car", "coffee"
   as "fee", or "how will I…" as a will.
═══════════════════════════════════════════════════════════════════ */
export const CARLOS_RULES: [RegExp, string][] = [
  [/\b(ask carlos)\b/, "default"],
  [/\b(languages?|translat\w+|(in|to) (spanish|english)|spanish)\b/, "language"],
  [/\b(refunds?|money back|(delete|close|remove) (my )?account)\b/, "cancel"],
  [/\b(terms of service|privacy policy|terms|arbitration|clickwrap)\b/, "legal"],
  [/\b(death cert\w*|coroner|probate|funeral home letters?|proof of (death|passing)|confirm\w* (of )?(passing|death)|legacy claims?|claim links?|submit (a )?claim)\b/, "confirmation of passing"],
  [/\b(secret vault|pin)\b/, "secret vault"],
  [/\b(vital ?clone|ai clone|voice clone|clone)\b/, "vital clone"],
  [/\b(identity (check|verification)|verify (my )?identity|didit|selfie|face (check|match)|kyc)\b/, "identity check"],
  [/\b(disaster\w*|emergency (recovery|export|access)|bypass|bulk export|wildfire|hurricane|storm)\b/, "disaster"],
  [/\b(pet emergency contacts?|pet caretakers?|(looks?|cares?) (after|for) my (pets?|dogs?|cats?)|takes? care of my (pets?|dogs?|cats?))\b/, "pet emergency contact"],
  [/\b(shared with me|access portal|named me|i am a (legacy|guardian) contact|i'?m a (legacy|guardian) contact|contact portal)\b/, "shared with me"],
  [/\b(id keeper|id cards?|insurance cards?|passports?|driver'?s? licen[cs]e|social security|medicare|green card|identification)\b/, "id keeper"],
  [/\b(receipts?|expenses?|cpa|accountant|tax.?deductible|deductions?|ocr)\b/, "receipts"],
  [/\b(auto.?pay|subscriptions? i (have|pay)|my subscriptions|recurring (charges?|payments?|bills?)|netflix|streaming|cancellation (steps|instructions))\b/, "autopay"],
  [/\b(2fa|two.?factor|two.?step|authenticator|otp|verification codes?|encryption|encrypted|aes)\b/, "2fa"],
  [/\b(change|reset|forgot|update)\b.*\bpassword\b|\b(account settings?|account (and|&) profile|my account|my profile|profile photo|change (my )?email|edit (my )?name)\b/, "account"],
  [/\b(password manager|passwords?|credentials?|usernames?|logins?|passphrase)\b/, "password"],
  [/\b(notifications?|bell|alerts? in the app|push)\b/, "notifications"],
  [/\b(tour|tutorial|walk.?through|getting started|setup (steps?|guide|checklist)|(hide|show|open|close) (the |my )?guide|new here|(do|start) first)\b|\? button|question mark/, "getting started"],
  [/\b(install\w*|home screen|mobile app|phone app|iphone|android|pwa|app store)\b/, "install app"],
  [/\b(attachments?|sync\w*)\b/, "sync"],
  [/\b(calendar)\b/, "calendar"],
  [/\b(custom folders?|sub.?folders?|my own folders?|new folders?|(delete|remove|rename) (a |my |the )?(folder|document|file)s?|(replace|update) (a |my |the )?(document|file)s?)\b/, "file cabinet"],
  // The page is called "Reminders" (client 12-19), so a bare "reminders"
  // means the page; only questions about the emails reach "reminders".
  [/\b(reminder emails?|email reminders?|reminder notifications?|remind(s|ed|ing)? me|emails? (me )?(before|about))\b/, "reminders"],
  [/\b(folders (and|&) reminders|reminders (and|&) occasions|occasions?|birthday reminders?|anniversar\w+|reminders?)\b/, "organize"],
  [/\bremind\w*\b/, "reminders"],
  [/\b(scan|scanner|scanning)\b/, "scan"],
  [/\b(white glove|concierge|specialists?|not (good with )?tech\w*|set (it|everything) up for me|waiver)\b/, "white glove"],
  [/\b(white.?label|own brand|resell\w*)\b/, "white label"],
  [/\b(partners?|partnerships?|law firms?|attorneys? refer\w*|financial advisors?|funeral homes?)\b/, "partner"],
  [/\b(legacy contacts?|primary contact|contingent|chain of authority|next of kin)\b/, "legacy contact"],
  [/\b(guardian contacts?|guardians?|view.?only|incapacitat\w*)\b/, "guardian contact"],
  [/\b(emergency contacts?|in case of emergency|ice contact)\b/, "emergency contact"],
  [/\$?\b199\b|\b(continuation fee|legacy access fee|activate legacy access|legacy fee|fees?)\b/, "199"],
  [/\b(legacy vault|vault export|legacy package|export (my|the) vault|download everything|after i (pass|die)|when i (pass|die)|what happens (to my (vault|data|account) )?(after|when))\b/, "legacy vault"],
  [/\b(messages? to loved ones|letters? to|sealed messages?|seal\w*|deliver\w* (a |my )?messages?|birthday messages?|leave (a |an )?(video|letter|voice note|recording|message)s?)\b/, "messages"],
  [/\b(final wish\w*|funerals?|burial|cremation|bequests?|estate instructions?|obituar\w*)\b/, "final wishes"],
  [/\b(wills|my will|last will|living will|testament|trusts?|power of attorney|advance directives?)\b/, "wills"],
  [/\b(medical|allerg\w*|medications?|prescriptions?|blood type|dnr|organ donor|doctors?|physicians?)\b/, "medical"],
  [/\b(warrant\w*)\b/, "warranties"],
  [/\b(utilit\w*|electric\w*|gas bill|water bill|internet bill|hoa)\b/, "utilities"],
  [/\b(insurance|policy|policies|life insurance|beneficiar\w*)\b/, "insurance"],
  [/\b(plaid|(connect|link|sync)\w* (my |a |your )?(bank|accounts?)|bank (connection|link)\w*|refresh balances?)\b/, "plaid"],
  [/\b(financial|bank\w*|investments?|retirement|401k|ira|tax(es)?|business records?|debts?|loans?|mortgages?|credit cards?)\b/, "financial"],
  [/\b(assets?|vehicles?|cars?|trucks?|suvs?|firearms?|guns?|weapons?( locker)?|knives|swords|collectibles?|keepsakes?|heirlooms?|jewelry|real estate|propert(y|ies)|house|home deed)\b/, "assets"],
  [/\b(jobs?|employ\w*|careers?|employers?|work history|salary|supervisors?|resume)\b/, "job"],
  [/\b(travel\w*|trips?|vacations?|destinations?|hotels?|flights?|itinerar\w*)\b/, "travel"],
  [/\b(favorite places?|restaurants?|coffee shops?|parks?|places? i love)\b/, "favorite places"],
  [/\b(daycare|day care|childcare|child care|pick.?ups?|drop.?offs?)\b/, "daycare"],
  [/\b(kids'? activit\w*|activit\w*|soccer|dance|swim\w*|piano|coach\w*|sports?)\b/, "kids"],
  [/\b(pets?|dogs?|cats?|animals?|vets?|veterinar\w*|vaccin\w*|feeding|pet care)\b/, "pet"],
  [/\b(memor\w*|home videos?|video memories|audio memories|goals?|awards?|achievements?|bucket list|photos?)\b/, "memories"],
  [/\b(diary|journal\w*|audio entr\w*|voice notes?)\b/, "diary"],
  [/\b(family (and|&) friends|contact book|groups?|blast email|bcc)\b/, "family friends"],
  [/\b(affiliat\w*|earn\w*|referrals?|refer|commissions?)\b/, "affiliate"],
  [/\b(cancel\w*|delete (my )?account|close (my )?account|refunds?|money back)\b/, "cancel"],
  [/\b(sign ?up|get started|create (an |my )?account|register|join|choose (a |my )?plan|onboarding)\b/, "signup"],
  [/\b(terms|privacy|legal|arbitration|acknowledg\w*|clickwrap|consents?)\b/, "legal"],
  [/\b(secure|security|safe|hack\w*|zero.?knowledge)\b/, "security"],
  [/\b(storage|gb|tb|overage|metering|usage|allowance|space|full|limit|invoices?|card on file|update (my )?card)\b/, "storage"],
  [/\b(plans?|pric\w*|subscriptions?|cost\w*|starter|foundation|legacy archive|legacy pro|upgrade\w*|downgrade\w*|bill(ed|ing)?|pay(ing|ment)?|cards?|free)\b/, "plans"],
  [/\b(dashboard|home page|homepage|completion|how complete)\b/, "dashboard"],
  [/\b(cabinet|folders?|documents?|upload\w*|files?)\b/, "file cabinet"],
  [/\b(support|contact (you|us|support|someone)|talk to (a |someone|person)|human|real person|phone number|email you)\b/, "support"],
  [/\b(navigate|where is|where do i|where can i|how do i find|menu|sidebar|sections?|map|find)\b/, "navigate"],
  [/^(hi|hello|hey|howdy|good (morning|afternoon|evening))\b|\b(help|what can you|what do you|carlos|who are you)\b/, "default"],
];

/* Every sidebar page → the topic that describes it. guides.test.ts checks
   this covers every id in Layout.tsx navGroups, and that a plain question
   naming the page reaches this topic. */
export const PAGE_TOPICS: Record<string, string> = {
  "dashboard": "dashboard",
  "fpd-ai": "default",
  "contacts-legacy": "legacy contact",
  "contacts-guardian": "guardian contact",
  "file-cabinet": "file cabinet",
  "organize": "organize",
  "calendar": "calendar",
  "final-wishes": "final wishes",
  "wills-trusts": "wills",
  "medical-info": "medical",
  "financial-records": "financial",
  "insurance-policies": "insurance",
  "receipts-expenses": "receipts",
  "personal-assets": "assets",
  "utilities": "utilities",
  "family-memories": "memories",
  "pet-records": "pet",
  "messages-loved-ones": "messages",
  "digital-diary": "diary",
  "job-history": "job",
  "id-keeper": "id keeper",
  "warranties": "warranties",
  "travel-planner": "travel",
  "favorite-places": "favorite places",
  "daycare-info": "daycare",
  "kids-activities": "kids",
  "family-friends": "family friends",
  "password-manager": "password",
  "subscription-manager": "autopay",
  "legacy-continuation": "199",
  "disaster-recovery": "disaster",
  "account-settings": "account",
  "storage-usage": "storage",
  "affiliate": "affiliate",
  "white-glove": "white glove",
  "vital-clone": "vital clone",
};

/** The topic a question reaches, or null when nothing matches. */
export const carlosTopic = (query: string, pack?: GuidePack | null) => findTopic(query, CARLOS_RULES, pack);

export function carlosAnswer(query: string, ctx: GuideContext = {}, pack?: GuidePack | null, known?: string | null): string {
  const topic = carlosTopic(query, pack) ?? known, w = pack?.words ?? EN_WORDS;
  if (topic === "plans" && ctx.plans?.length) return fillTokens(`**${w.plansTitle}**\n\n${plansTable(ctx.plans, w)}\n\n${w.plansAfter}`, ctx, w);
  if (topic === "language" && !ctx.languages?.length) return ENGLISH_ONLY;
  if (topic) return fillTokens(pack?.topics[topic] ?? CARLOS_TOPICS[topic], ctx, w);
  return fillTokens(w.notFound(query), ctx, w);
}

/* Suggestion chips and the page's popular questions. The test makes sure
   each one reaches a real answer. */
export const CARLOS_SUGGESTIONS = [
  "How do I navigate the platform?",
  "What is a Legacy Contact?",
  "How does the Activate Legacy Access fee work?",
  "What happens to my vault after I pass?",
  "How does White Glove work?",
  "What's the difference between plans?",
  "How do I set up 2FA?",
  "How do I send receipts to my CPA?",
  "What is Disaster Protection?",
  "How do I open Vital Clone?",
];
