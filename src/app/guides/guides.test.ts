/* Carlos and Josh must know every section. Run: npm run test:guides
   (node --test; Node 22.18+ runs TypeScript directly).

   The page lists are read from the real menus (Layout.tsx, AdminLayout.tsx,
   MasterAdmin.tsx), so adding a page without teaching the guides fails here. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  CARLOS_TOPICS, CARLOS_RULES, PAGE_TOPICS, CARLOS_SUGGESTIONS, carlosTopic, carlosAnswer, fillTokens,
} from "./carlosGuide.ts";
import { JOSH_TOPICS, JOSH_RULES, ADMIN_PAGE_TOPICS, JOSH_SUGGESTIONS, joshTopic, joshAnswer } from "./joshGuide.ts";

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(here, rel), "utf8");

/** { id: "x", label: "Y" } pairs inside a source file's slice. */
function navItems(src: string): { id: string; label: string }[] {
  return [...src.matchAll(/\{\s*id:\s*"([a-z0-9_-]+)",\s*label:\s*"([^"]+)"/g)].map(m => ({ id: m[1], label: m[2] }));
}
const between = (src: string, start: string, end: string) => {
  const a = src.indexOf(start); assert.ok(a >= 0, `marker not found: ${start}`);
  const b = src.indexOf(end, a); assert.ok(b > a, `marker not found: ${end}`);
  return src.slice(a, b);
};

const memberNav = navItems(between(read("../components/Layout.tsx"), "const navGroups", "\n];"));
const adminNav = navItems(between(read("../components/admin/AdminLayout.tsx"), "Command Center", "pageMeta"));
const commandTabs = navItems(between(read("../components/admin/MasterAdmin.tsx"), "const allTabs", "];"));

test("the menus were read", () => {
  assert.ok(memberNav.length >= 35, `member nav: ${memberNav.length}`);
  assert.ok(adminNav.length >= 15, `admin nav: ${adminNav.length}`);
  assert.ok(commandTabs.length >= 14, `command tabs: ${commandTabs.length}`);
});

test("every member sidebar page has a Carlos topic, and its name reaches it", () => {
  const misses: string[] = [];
  for (const { id, label } of memberNav) {
    const topic = PAGE_TOPICS[id];
    assert.ok(topic, `Carlos has no topic for sidebar page "${label}" (${id}): add it to PAGE_TOPICS`);
    assert.ok(CARLOS_TOPICS[topic], `PAGE_TOPICS["${id}"] points at missing topic "${topic}"`);
    for (const q of [`How does ${label} work?`, `What is ${label}?`, `Where is ${label}?`]) {
      if (carlosTopic(q) !== topic) misses.push(`"${q}" reached "${carlosTopic(q)}", expected "${topic}"`);
    }
  }
  assert.deepEqual(misses, []);
});

test("every admin page and Command Center tab has a Josh topic, and its name reaches it", () => {
  for (const { id, label } of [...adminNav, ...commandTabs]) {
    const topic = ADMIN_PAGE_TOPICS[id];
    assert.ok(topic, `Josh has no topic for admin page "${label}" (${id}): add it to ADMIN_PAGE_TOPICS`);
    assert.ok(JOSH_TOPICS[topic], `ADMIN_PAGE_TOPICS["${id}"] points at missing topic "${topic}"`);
    if (label === "Master Admin") continue; // a hub, answered by "overview"
    const q = `How does ${label} work?`;
    assert.equal(joshTopic(q), topic, `"${q}" reached "${joshTopic(q)}", expected "${topic}"`);
  }
});

test("every rule points at an answer that exists", () => {
  for (const [re, key] of CARLOS_RULES) assert.ok(CARLOS_TOPICS[key], `Carlos rule ${re} → missing "${key}"`);
  for (const [re, key] of JOSH_RULES) assert.ok(JOSH_TOPICS[key], `Josh rule ${re} → missing "${key}"`);
});

test("every Carlos and Josh topic can be reached by some rule", () => {
  const carlosReached = new Set(CARLOS_RULES.map(([, k]) => k));
  for (const k of Object.keys(CARLOS_TOPICS)) assert.ok(carlosReached.has(k), `Carlos topic "${k}" has no rule`);
  const joshReached = new Set(JOSH_RULES.map(([, k]) => k));
  for (const k of Object.keys(JOSH_TOPICS)) assert.ok(joshReached.has(k), `Josh topic "${k}" has no rule`);
});

test("every suggestion chip and popular question gets a real answer", () => {
  const popular = [...read("../components/AIAgent.tsx").matchAll(/\{\s*q:\s*"([^"]+)"/g)].map(m => m[1]);
  assert.ok(popular.length >= 4);
  const unanswered = [...CARLOS_SUGGESTIONS, ...popular].filter(q => !carlosTopic(q)).map(q => `Carlos: ${q}`)
    .concat(JOSH_SUGGESTIONS.filter(q => !joshTopic(q)).map(q => `Josh: ${q}`));
  assert.deepEqual(unanswered, []);
});

/* Plain-English questions members and visitors really ask. */
const CARLOS_CASES: [string, string][] = [
  ["How do I replay the tour?", "getting started"],
  ["Where is the getting started guide?", "getting started"],
  ["how do I hide the guide", "getting started"],
  ["I'm new here, what do I do first?", "getting started"],
  ["what does the ? button do", "getting started"],
  ["How do I get started?", "signup"],
  ["Where do I find my will?", "wills"],
  ["How do I add my lawyer as a guardian?", "guardian contact"],
  ["who gets access when I die", "legacy vault"],
  ["what documents do you need for a death certificate claim", "confirmation of passing"],
  ["how much is the legacy access fee", "199"],
  ["Is my data encrypted?", "2fa"],
  ["I forgot my vault passphrase", "password"],
  ["I forgot my password", "account"],
  ["how do I cancel my subscription to final pass down", "cancel"],
  ["can I get a refund", "cancel"],
  ["delete my account", "cancel"],
  ["how do I send my receipts to my accountant", "receipts"],
  ["which receipts are tax deductible", "receipts"],
  ["where do I list my Netflix and other recurring charges", "autopay"],
  ["what happens in a wildfire", "disaster"],
  ["how do I open Vital Clone", "vital clone"],
  ["who looks after my dog if something happens", "pet emergency contact"],
  ["add my dog's vet", "pet"],
  ["where is the Secret Vault", "secret vault"],
  ["can I make my own folders with subfolders", "file cabinet"],
  ["how do I delete a folder I made", "file cabinet"],
  ["replace a document with a new version", "file cabinet"],
  ["birthday reminders", "organize"],
  ["what's on my calendar", "calendar"],
  ["how do I install the app on my iphone", "install app"],
  ["the bell at the top", "notifications"],
  ["I am a legacy contact, where do I see the vault", "shared with me"],
  ["how much does it cost", "plans"],
  ["is there a free plan", "plans"],
  ["I ran out of storage", "storage"],
  ["how do I update my card", "storage"],
  ["how do I sign up", "signup"],
  ["what is your refund policy", "cancel"],
  ["terms of service", "legal"],
  ["how do I become a partner as a law firm", "partner"],
  ["can I resell this under my own brand", "white label"],
  ["I'm not good with technology", "white glove"],
  ["how do affiliates earn", "affiliate"],
  ["life insurance policy", "insurance"],
  ["my health insurance card", "id keeper"],
  ["blood type and allergies", "medical"],
  ["my 401k", "financial"],
  ["firearms", "assets"],
  ["my car", "assets"],
  ["daycare pickup list", "daycare"],
  ["soccer schedule", "kids"],
  ["record a voice memory", "memories"],
  ["journal entry", "diary"],
  ["leave a video for my daughter's birthday", "messages"],
  ["funeral music", "final wishes"],
  ["passport expiry", "id keeper"],
  ["warranty for my fridge", "warranties"],
  ["trip to Italy", "travel"],
  ["favorite restaurant", "favorite places"],
  ["electric bill account", "utilities"],
  ["my job history", "job"],
  ["email a group of family", "family friends"],
  ["how do I scan a document", "scan"],
  ["upload a file", "file cabinet"],
  ["talk to a real person", "support"],
  ["hello", "default"],
  ["where is everything", "navigate"],
];

test("Carlos sends plain questions to the right answer", () => {
  assert.deepEqual(CARLOS_CASES.filter(([q, w]) => carlosTopic(q) !== w).map(([q, w]) => `"${q}" → ${carlosTopic(q)} (want ${w})`), []);
});

const JOSH_CASES: [string, string][] = [
  ["How do I activate a vault after someone passes?", "continuation"],
  ["activate the vault", "continuation"],
  ["mark a user as deceased", "legacy claims"],
  ["how do I approve an ID", "verify id"],
  ["grant a bypass to a member", "disaster recovery"],
  ["is the system down", "system health"],
  ["change the price of Foundation", "subscription config"],
  ["sync catalog", "subscription config"],
  ["turn on maintenance mode", "settings"],
  ["feature flags", "settings"],
  ["invite a new admin", "admin team"],
  ["what can a support agent do", "admin team"],
  ["send an announcement to all users", "push notifications"],
  ["edit the welcome email template", "email templates"],
  ["export the user list as csv", "reports"],
  ["pay affiliates", "payouts"],
  ["how are affiliate commissions calculated", "payouts"],
  ["approve an affiliate application", "affiliate admin"],
  ["invite a law firm partner", "partner"],
  ["assign a specialist to a white glove client", "white glove admin"],
  ["white label packages", "wl onboarding"],
  ["custom domain for a white label customer", "white label"],
  ["is crypto live", "crypto"],
  ["paypal", "payment processors"],
  ["api keys", "enterprise api"],
  ["vital clone partner link", "vital clone"],
  ["MRR this month", "revenue"],
  ["daily active users", "analytics"],
  ["who changed this account", "audit log"],
  ["where are the signed consents", "compliance"],
  ["did this member accept the clickwrap", "compliance"],
  ["suspend a user", "users"],
  ["waiver reasons", "users"],
  ["storage overage", "storage"],
  ["I just started as finance manager", "new hire"],
  ["hello", "default"],
];

test("Josh sends plain questions to the right answer", () => {
  assert.deepEqual(JOSH_CASES.filter(([q, w]) => joshTopic(q) !== w).map(([q, w]) => `"${q}" → ${joshTopic(q)} (want ${w})`), []);
});

test("whole words only: Carlos is not a car, coffee is not a fee, login is not the audit log", () => {
  assert.notEqual(carlosTopic("Who is Carlos?"), "assets");
  assert.notEqual(carlosTopic("favorite coffee shop"), "199");
  assert.notEqual(joshTopic("a user can't login"), "audit log");
});

test("prices come from the live catalog, never typed into an answer", () => {
  const priceLike = /\$\d/;
  const allowed = new Set(["plans", "affiliate"]); // the fallback table; % only
  for (const [k, v] of Object.entries(CARLOS_TOPICS)) if (!allowed.has(k)) assert.ok(!priceLike.test(v), `Carlos "${k}" types a price; use a {TOKEN}`);
  for (const [k, v] of Object.entries(JOSH_TOPICS)) assert.ok(!priceLike.test(v.replace(/\$199 Continuation Fee Log|\$0\b|\$0\.50/g, "")), `Josh "${k}" types a price; use a {TOKEN}`);
  const filled = carlosAnswer("how much is the legacy access fee", { feeAmount: 199, feeMonths: 24 });
  assert.match(filled, /\$199/); assert.match(filled, /24 months/);
  assert.ok(!/\{[A-Z_]+\}/.test(carlosAnswer("what is disaster protection")), "a {TOKEN} was left unfilled");
  assert.ok(!/\{[A-Z_]+\}/.test(joshAnswer("white glove billing")), "a {TOKEN} was left unfilled");
  assert.equal(fillTokens("{SUPPORT}", {}), "support@finalpassdown.com");
});
