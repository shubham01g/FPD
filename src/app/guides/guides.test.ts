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
import { CARLOS_ES } from "./carlosGuide.es.ts";
import { JOSH_ES } from "./joshGuide.es.ts";
import { CARLOS_ZH } from "./carlosGuide.zh.ts";
import { JOSH_ZH } from "./joshGuide.zh.ts";
import { CARLOS_VI } from "./carlosGuide.vi.ts";
import { JOSH_VI } from "./joshGuide.vi.ts";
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
  ["How do I change the language?", "language"],
  ["Can I use the site in Spanish?", "language"],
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
  ["can members use the site in Spanish", "language"],
  ["how does a claimant verify their ID", "legacy claims"],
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

/* ── Every language ───────────────────────────────────────────────── */
const dict = (code: string) => JSON.parse(read(`../i18n/lang/${code}.json`)) as Record<string, string>;
const es = dict("es"), zh = dict("zh"), vi = dict("vi");
const PACKS = [
  { lang: "Spanish", words: es, carlos: CARLOS_ES, josh: JOSH_ES, ask: (l: string) => [`¿Cómo funciona ${l}?`, `¿Dónde está ${l}?`] },
  { lang: "Chinese", words: zh, carlos: CARLOS_ZH, josh: JOSH_ZH, ask: (l: string) => [`${l}怎么用？`, `${l}在哪里？`] },
  { lang: "Vietnamese", words: vi, carlos: CARLOS_VI, josh: JOSH_VI, ask: (l: string) => [`${l} hoạt động thế nào?`, `${l} ở đâu?`] },
];
const tokens = (t: string) => [...new Set(t.match(/\{[A-Z_]+\}|\{\{\w+\}\}/g) ?? [])].sort();

for (const p of PACKS) test(`${p.lang}: every topic has an answer with the same live values, links and tables`, () => {
  for (const [name, en, pack] of [["Carlos", CARLOS_TOPICS, p.carlos], ["Josh", JOSH_TOPICS, p.josh]] as const) {
    assert.deepEqual(Object.keys(pack.topics).sort(), Object.keys(en).sort(), `${name}: topics differ`);
    for (const [k, v] of Object.entries(en)) {
      const t = pack.topics[k];
      assert.deepEqual(tokens(t), tokens(v), `${name} "${k}": {TOKENS} differ`);
      const rows = (x: string) => x.split("\n").filter((l) => l.startsWith("|")).length;
      assert.equal(rows(t), rows(v), `${name} "${k}": table rows differ`);
      assert.equal((t.match(/\*\*/g) ?? []).length % 2, 0, `${name} "${k}": a ** is not closed`);
      assert.ok(!t.includes("****"), `${name} "${k}": two bold texts touch`);
      assert.deepEqual((t.match(/\d+%/g) ?? []).sort(), (v.match(/\d+%/g) ?? []).sort(), `${name} "${k}": percentages differ`);
    }
    for (const [re, key] of pack.rules) assert.ok(en[key], `${name} rule ${re} → missing "${key}"`);
  }
});

for (const p of PACKS) test(`${p.lang}: the menu names in the answers are the ones on screen`, () => {
  for (const { id, label } of memberNav) {
    const shown = p.words[label] ?? label;
    assert.ok(p.carlos.topics.navigate.includes(shown), `"${shown}" (${id}) is not in Carlos's list of sections`);
  }
  for (const { label } of adminNav) {
    const shown = p.words[label] ?? label;
    assert.ok(Object.values(p.josh.topics).some((t) => t.includes(shown)), `Josh never names "${shown}"`);
  }
});

for (const p of PACKS) test(`${p.lang}: a page's name reaches its topic`, () => {
  const misses: string[] = [];
  const ask = (label: string) => p.ask(p.words[label] ?? label);
  for (const { id, label } of memberNav) for (const q of ask(label)) if (carlosTopic(q, p.carlos) !== PAGE_TOPICS[id]) misses.push(`Carlos "${q}" → ${carlosTopic(q, p.carlos)} (want ${PAGE_TOPICS[id]})`);
  for (const { id, label } of [...adminNav, ...commandTabs]) {
    if (label === "Master Admin") continue;
    const q = ask(label)[0];
    if (joshTopic(q, p.josh) !== ADMIN_PAGE_TOPICS[id]) misses.push(`Josh "${q}" → ${joshTopic(q, p.josh)} (want ${ADMIN_PAGE_TOPICS[id]})`);
  }
  assert.deepEqual(misses, []);
});

const CARLOS_CASES_ES: [string, string][] = [
  ["¿Cómo cambio el idioma?", "language"],
  ["quiero verlo en inglés", "language"],
  ["¿Cómo me oriento en la plataforma?", "navigate"], ["¿Qué es un Contacto de Legado?", "legacy contact"],
  ["¿Cómo funciona la tarifa para Activar el Acceso al Legado?", "199"], ["¿Qué pasa con mi bóveda cuando yo fallezca?", "legacy vault"],
  ["¿Cómo funciona White Glove?", "white glove"], ["¿Qué diferencia hay entre los planes?", "plans"], ["¿Cómo configuro la 2FA?", "2fa"],
  ["¿Cómo envío los recibos a mi contador?", "receipts"], ["¿Qué es la Protección ante desastres?", "disaster"], ["¿Cómo abro Vital Clone?", "vital clone"],
  ["olvide mi contraseña", "account"], ["olvidé la frase de acceso", "password"], ["¿cómo cancelo mi plan?", "cancel"], ["quiero un reembolso", "cancel"], ["borrar mi cuenta", "cancel"],
  ["¿quién cuida a mi perro?", "pet emergency contact"], ["vacunas de mi perro", "pet"], ["¿cuánto cuesta?", "plans"], ["hay un plan gratis", "plans"],
  ["me quedé sin espacio", "storage"], ["actualizar mi tarjeta", "storage"], ["¿cómo subo un documento?", "file cabinet"], ["crear una carpeta nueva", "file cabinet"],
  ["poliza de vida", "insurance"], ["mi pasaporte", "id keeper"], ["¿qué documentos piden para una reclamación?", "confirmation of passing"], ["certificado de defunción", "confirmation of passing"],
  ["¿dónde está mi testamento?", "wills"], ["música para el funeral", "final wishes"], ["dejar un video para mi hija", "messages"], ["mi carro", "assets"], ["mis alergias", "medical"],
  ["recordatorios de cumpleaños", "organize"], ["instalar en mi iphone", "install app"], ["¿mis datos están cifrados?", "2fa"], ["¿es seguro?", "security"], ["hablar con una persona", "support"],
  ["¿cómo gano dinero refiriendo amigos?", "affiliate"], ["conectar mi banco", "plaid"], ["préstamos e hipoteca", "financial"], ["escanear un documento", "scan"],
  ["¿cómo me registro?", "signup"], ["viaje a Italia", "travel"], ["horario de fútbol", "kids"], ["restaurante favorito", "favorite places"], ["cuenta de luz", "utilities"], ["¿cómo repito el recorrido?", "getting started"], ["hola", "default"], ["¿quién es Carlos?", "default"],
  ["what is a legacy contact", "legacy contact"], ["how do I cancel", "cancel"], // English still works
];
const JOSH_CASES_ES: [string, string][] = [
  ["¿Cómo cambio el idioma?", "language"],
  ["¿Cómo activo una bóveda después de un fallecimiento?", "continuation"], ["marcar a un usuario como fallecido", "legacy claims"], ["¿cómo apruebo una identificación?", "verify id"],
  ["¿se cayó el sistema? el sistema está caído", "system health"], ["cambiar el precio de Foundation", "subscription config"], ["modo de mantenimiento", "settings"],
  ["invitar a un nuevo administrador", "admin team"], ["enviar un anuncio a todos los usuarios", "push notifications"], ["exportar usuarios en csv", "reports"], ["pagar a los afiliados", "payouts"],
  ["tarjeta nueva para un miembro", "users"], ["suspender un usuario", "users"], ["claves de API", "enterprise api"], ["¿quién cambió esta cuenta?", "audit log"], ["MRR de este mes", "revenue"], ["conceder acceso de emergencia", "disaster recovery"], ["hola", "default"],
  ["mark a user as deceased", "legacy claims"],
];
test("Spanish: plain questions reach the right answer", () => {
  const wrong = CARLOS_CASES_ES.filter(([q, w]) => carlosTopic(q, CARLOS_ES) !== w).map(([q, w]) => `Carlos "${q}" → ${carlosTopic(q, CARLOS_ES)} (want ${w})`)
    .concat(JOSH_CASES_ES.filter(([q, w]) => joshTopic(q, JOSH_ES) !== w).map(([q, w]) => `Josh "${q}" → ${joshTopic(q, JOSH_ES)} (want ${w})`))
    .concat(CARLOS_ES.suggestions.filter((q) => !carlosTopic(q, CARLOS_ES)), JOSH_ES.suggestions.filter((q) => !joshTopic(q, JOSH_ES)));
  assert.deepEqual(wrong, []);
});

test("Spanish: the translated question buttons reach the same answer, and an answer survives a switch to English", () => {
  const popular = [...read("../components/AIAgent.tsx").matchAll(/\{ q: "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(popular.length >= 6);
  for (const q of popular) assert.equal(carlosTopic(es[q], CARLOS_ES), carlosTopic(q), q);
  assert.equal(carlosAnswer("quiero un reembolso", {}, null, "cancel"), carlosAnswer("how do I cancel", {}));
  assert.equal(joshAnswer("tarjeta nueva", {}, null, "users"), joshAnswer("how do I suspend a user", {}));
});

test("Spanish: live values are worded in Spanish, and nothing is left unfilled", () => {
  const plans = [{ name: "Starter", price_monthly: 1.99, price_annual: 0, storage_gb: 1, max_contacts: 1, overage_rate: 0, pass_days: 14 }, { name: "Legacy Vault", price_monthly: 129.99, price_annual: 1247.9, storage_gb: 1024, max_contacts: -1, overage_rate: 0.4 }];
  const table = carlosAnswer("¿cuánto cuesta?", { plans }, CARLOS_ES);
  assert.match(table, /\| Starter \| \$1\.99 una sola vez por 14 días .*\| Se detiene en 1 GB \|/); assert.match(table, /\| Legacy Vault \| \$129\.99 \| \$1247\.90\/año \| 1 TB \| Ilimitados \| \$0\.40\/GB \|/);
  assert.match(carlosAnswer("how much does it cost", { plans }), /\| Legacy Vault \| \$129\.99 \| \$1247\.90\/yr \| 1 TB \| Unlimited \| \$0\.40\/GB \|/);
  assert.match(carlosAnswer("la tarifa de legado", { feeAmount: 199, feeMonths: 24 }, CARLOS_ES), /\$199.*24 meses/s);
  assert.match(carlosAnswer("xyzzy", {}, CARLOS_ES), /No tengo una respuesta.*support@finalpassdown\.com/s);
  for (const t of [...Object.values(CARLOS_ES.topics), ...Object.values(JOSH_ES.topics)]) assert.ok(!/(?<!\{)\{[A-Z_]+\}(?!\})/.test(fillTokens(t, {}, CARLOS_ES.words)));
});

const CARLOS_CASES_ZH: [string, string][] = [
  ["怎么更改语言？", "language"], ["我想看英文版", "language"], ["怎么找到各个栏目？", "navigate"], ["忘记密码了", "account"], ["忘记口令怎么办", "password"],
  ["怎么取消套餐？", "cancel"], ["我要退款", "cancel"], ["删除我的账户", "cancel"], ["谁来照顾我的狗？", "pet emergency contact"], ["我家狗的疫苗", "pet"],
  ["多少钱？", "plans"], ["有免费套餐吗", "plans"], ["空间满了", "storage"], ["更新我的银行卡", "storage"], ["怎么上传文档？", "file cabinet"], ["新建一个文件夹", "file cabinet"],
  ["人寿保险", "insurance"], ["我的护照", "id keeper"], ["申领需要哪些文件？", "confirmation of passing"], ["死亡证明", "confirmation of passing"], ["我的遗嘱在哪里？", "wills"],
  ["葬礼的音乐", "final wishes"], ["给女儿留一段视频", "messages"], ["我的车", "assets"], ["我的过敏信息", "medical"], ["生日提醒", "organize"], ["装到 iPhone 上", "install app"],
  ["我的数据加密了吗？", "2fa"], ["这个网站安全吗？", "security"], ["我想找真人客服", "support"], ["推荐朋友怎么赚钱？", "affiliate"], ["连接我的银行", "plaid"], ["房贷和贷款", "financial"],
  ["扫描一份文档", "scan"], ["怎么注册？", "signup"], ["去意大利旅行", "travel"], ["足球训练时间", "kids"], ["喜欢的餐厅", "favorite places"], ["电费账户", "utilities"], ["怎么重新看导览？", "getting started"],
  ["如果我去世了会怎样？", "legacy vault"], ["保险库怎么导出", "legacy vault"], ["你好", "default"], ["Carlos 是谁？", "default"], ["what is a legacy contact", "legacy contact"],
];
const JOSH_CASES_ZH: [string, string][] = [
  ["怎么更改语言？", "language"], ["会员离世后如何激活保险库？", "continuation"], ["把用户标记为已故", "legacy claims"], ["如何批准身份验证？", "verify id"], ["系统宕机了吗？", "system health"],
  ["更改 Foundation 的价格", "subscription config"], ["维护模式", "settings"], ["邀请新管理员", "admin team"], ["给所有用户发公告", "push notifications"], ["把用户导出为 csv", "reports"], ["给推广联盟成员付款", "payouts"],
  ["给会员换一张新银行卡", "users"], ["停用一个用户", "users"], ["API 密钥", "enterprise api"], ["谁修改了这个账户？", "audit log"], ["这个月的 MRR", "revenue"], ["授予紧急访问", "disaster recovery"], ["你好", "default"],
  ["mark a user as deceased", "legacy claims"],
];
test("Chinese: plain questions and the question buttons reach the right answer", () => {
  const wrong = CARLOS_CASES_ZH.filter(([q, w]) => carlosTopic(q, CARLOS_ZH) !== w).map(([q, w]) => `Carlos "${q}" → ${carlosTopic(q, CARLOS_ZH)} (want ${w})`)
    .concat(JOSH_CASES_ZH.filter(([q, w]) => joshTopic(q, JOSH_ZH) !== w).map(([q, w]) => `Josh "${q}" → ${joshTopic(q, JOSH_ZH)} (want ${w})`))
    // The suggestions are the Spanish ones, in the same order.
    .concat(CARLOS_ZH.suggestions.filter((q, i) => carlosTopic(q, CARLOS_ZH) !== carlosTopic(CARLOS_ES.suggestions[i], CARLOS_ES)), JOSH_ZH.suggestions.filter((q, i) => joshTopic(q, JOSH_ZH) !== joshTopic(JOSH_ES.suggestions[i], JOSH_ES)));
  for (const [, q] of read("../components/AIAgent.tsx").matchAll(/\{ q: "([^"]+)"/g)) if (carlosTopic(zh[q], CARLOS_ZH) !== carlosTopic(q)) wrong.push(q);
  assert.deepEqual(wrong, []);
});

test("Chinese: live values are worded in Chinese, and nothing is left unfilled", () => {
  const plans = [{ name: "Starter", price_monthly: 1.99, price_annual: 0, storage_gb: 1, max_contacts: 1, overage_rate: 0, pass_days: 14 }, { name: "Legacy Vault", price_monthly: 129.99, price_annual: 1247.9, storage_gb: 1024, max_contacts: -1, overage_rate: 0.4 }];
  const table = carlosAnswer("多少钱？", { plans }, CARLOS_ZH);
  assert.match(table, /\| Starter \| \$1\.99 一次性，14 天.*\| 达到 1 GB 后停止 \|/); assert.match(table, /\| Legacy Vault \| \$129\.99 \| \$1247\.90\/年 \| 1 TB \| 不限 \| \$0\.40\/GB \|/);
  assert.match(carlosAnswer("传承延续费", { feeAmount: 199, feeMonths: 24 }, CARLOS_ZH), /\$199.*24 个月/s);
  assert.match(carlosAnswer("xyzzy", {}, CARLOS_ZH), /没有关于“xyzzy”的答案.*support@finalpassdown\.com/s);
  assert.match(carlosAnswer("怎么更改语言？", { languages: ["es", "zh"] }, CARLOS_ZH), /使用英语、西班牙语或中文阅读/);
  for (const t of [...Object.values(CARLOS_ZH.topics), ...Object.values(JOSH_ZH.topics)]) assert.ok(!/(?<!\{)\{[A-Z_]+\}(?!\})/.test(fillTokens(t, {}, CARLOS_ZH.words)));
});

const CARLOS_CASES_VI: [string, string][] = [
  ["Làm sao để đổi ngôn ngữ?", "language"], ["tôi muốn xem bằng tiếng Anh", "language"], ["quên mật khẩu", "account"], ["quen mat khau", "account"], ["quên cụm mật khẩu", "password"],
  ["Làm sao để thêm Người liên hệ Di sản?", "legacy contact"], ["Làm sao để hủy gói?", "cancel"], ["tôi muốn hoàn tiền", "cancel"], ["xóa tài khoản của tôi", "cancel"], ["Ai sẽ chăm sóc con chó của tôi?", "pet emergency contact"], ["tiêm phòng cho mèo", "pet"],
  ["Giá bao nhiêu?", "plans"], ["bao nhiêu tiền", "plans"], ["có gói miễn phí không", "plans"], ["hết dung lượng", "storage"], ["cập nhật thẻ của tôi", "storage"], ["Làm sao để tải tài liệu lên?", "file cabinet"], ["tạo thư mục mới", "file cabinet"],
  ["bảo hiểm nhân thọ", "insurance"], ["hộ chiếu của tôi", "id keeper"], ["Gửi yêu cầu cần những giấy tờ gì?", "confirmation of passing"], ["giấy chứng tử", "confirmation of passing"], ["Di chúc của tôi ở đâu?", "wills"],
  ["nhạc cho tang lễ", "final wishes"], ["để lại video cho con gái", "messages"], ["xe của tôi", "assets"], ["tôi bị dị ứng", "medical"], ["nhắc sinh nhật", "organize"], ["cài đặt trên iPhone", "install app"],
  ["dữ liệu của tôi có được mã hóa không?", "2fa"], ["trang này có an toàn không?", "security"], ["tôi muốn nói chuyện với nhân viên", "support"], ["giới thiệu bạn bè để kiếm tiền", "affiliate"], ["kết nối ngân hàng", "plaid"], ["ket noi ngan hang", "plaid"], ["khoản vay mua nhà", "financial"], ["khai thuế", "financial"],
  ["quét tài liệu", "scan"], ["Làm sao để đăng ký?", "signup"], ["chuyến đi Ý", "travel"], ["lịch tập bóng đá", "kids"], ["nhà hàng yêu thích", "favorite places"], ["hóa đơn điện", "utilities"], ["xem lại hướng dẫn", "getting started"],
  ["Nếu tôi qua đời thì sao?", "legacy vault"], ["khi tôi chết", "legacy vault"], ["tải xuống toàn bộ kho", "legacy vault"], ["Người giám hộ thấy được gì?", "guardian contact"], ["đổi email", "account"], ["gọi điện cho ai?", "support"], ["Xin chào", "default"], ["Carlos là ai?", "default"], ["what is a legacy contact", "legacy contact"],
];
const JOSH_CASES_VI: [string, string][] = [
  ["Làm sao để đổi ngôn ngữ?", "language"], ["kích hoạt kho sau khi hội viên qua đời", "continuation"], ["đánh dấu người dùng đã qua đời", "legacy claims"], ["Làm sao để duyệt giấy tờ?", "verify id"], ["Hệ thống có bị sập không?", "system health"],
  ["đổi giá gói Foundation", "subscription config"], ["chế độ bảo trì", "settings"], ["mời quản trị viên mới", "admin team"], ["gửi thông báo cho tất cả người dùng", "push notifications"], ["xuất người dùng ra csv", "reports"], ["trả tiền cho cộng tác viên", "payouts"],
  ["thẻ mới cho hội viên", "users"], ["tạm ngưng một người dùng", "users"], ["khóa API", "enterprise api"], ["Ai đã đổi tài khoản này?", "audit log"], ["MRR tháng này", "revenue"], ["cấp quyền truy cập khẩn cấp", "disaster recovery"], ["xin chào", "default"],
  ["mark a user as deceased", "legacy claims"],
];
test("Vietnamese: plain questions, with or without accents, reach the right answer", () => {
  const wrong = CARLOS_CASES_VI.filter(([q, w]) => carlosTopic(q, CARLOS_VI) !== w).map(([q, w]) => `Carlos "${q}" → ${carlosTopic(q, CARLOS_VI)} (want ${w})`)
    .concat(JOSH_CASES_VI.filter(([q, w]) => joshTopic(q, JOSH_VI) !== w).map(([q, w]) => `Josh "${q}" → ${joshTopic(q, JOSH_VI)} (want ${w})`))
    // The suggestions are the English ones, in the same order.
    .concat(CARLOS_VI.suggestions.filter((q, i) => carlosTopic(q, CARLOS_VI) !== carlosTopic(CARLOS_SUGGESTIONS[i])), JOSH_VI.suggestions.filter((q, i) => joshTopic(q, JOSH_VI) !== joshTopic(JOSH_SUGGESTIONS[i])));
  for (const [, q] of read("../components/AIAgent.tsx").matchAll(/\{ q: "([^"]+)"/g)) if (carlosTopic(vi[q], CARLOS_VI) !== carlosTopic(q)) wrong.push(q);
  assert.deepEqual(wrong, []);
});

test("Vietnamese: live values are worded in Vietnamese, and nothing is left unfilled", () => {
  const plans = [{ name: "Starter", price_monthly: 1.99, price_annual: 0, storage_gb: 1, max_contacts: 1, overage_rate: 0, pass_days: 14 }, { name: "Legacy Vault", price_monthly: 129.99, price_annual: 1247.9, storage_gb: 1024, max_contacts: -1, overage_rate: 0.4 }];
  const table = carlosAnswer("Giá bao nhiêu?", { plans }, CARLOS_VI);
  assert.match(table, /\| Starter \| \$1\.99 một lần cho 14 ngày.*\| Dừng ở 1 GB \|/); assert.match(table, /\| Legacy Vault \| \$129\.99 \| \$1247\.90\/năm \| 1 TB \| Không giới hạn \| \$0\.40\/GB \|/);
  assert.match(carlosAnswer("phí thừa kế", { feeAmount: 199, feeMonths: 24 }, CARLOS_VI), /\$199.*24 tháng/s);
  assert.match(carlosAnswer("xyzzy", {}, CARLOS_VI), /không có câu trả lời cho “xyzzy”.*support@finalpassdown\.com/s);
  assert.match(carlosAnswer("Làm sao để đổi ngôn ngữ?", { languages: ["es", "vi"] }, CARLOS_VI), /bằng tiếng Anh, tiếng Tây Ban Nha hoặc tiếng Việt\./);
  for (const t of [...Object.values(CARLOS_VI.topics), ...Object.values(JOSH_VI.topics)]) assert.ok(!/(?<!\{)\{[A-Z_]+\}(?!\})/.test(fillTokens(t, {}, CARLOS_VI.words)));
});

test("the answer about languages names only the ones switched on", () => {
  for (const ask of [carlosAnswer, joshAnswer]) {
    assert.match(ask("Can I use the site in Spanish?", {}), /English\*\* only/);
    assert.match(ask("Can I use the site in Spanish?", { languages: ["es"] }), /in English or Spanish\./);
    assert.match(ask("Can I use the site in Spanish?", { languages: ["es", "zh"] }), /in English, Spanish, or Chinese\./);
  }
  assert.match(carlosAnswer("¿Cómo cambio el idioma?", { languages: ["es"] }, CARLOS_ES), /en inglés o español\./);
});
