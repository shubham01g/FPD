/* Shows the whole site in another language (client 12-30, item 2).

   The app is written in English. This swaps the English text on the page for
   the translation in lang/<code>.json, in the browser, as React draws it.
   Nothing on the page is ever sent anywhere, so what members keep in their
   vault stays private, and text without a translation simply stays English.

   Left alone: anything inside translate="no", text boxes, and the words
   members type. Legal documents and consent wording stay in English because
   that is the text people agree to (see LegalLanguageNote).

   Every language is hidden until it is switched on: the site is in English
   and shows no language menu. The switch is the admin_settings row
   "languages_live" ("es" or "es,zh"), read through /public/platform, so it
   needs no new build. How to add a language or switch one on: README.md. */
import { createTranslator, type Dictionary } from "./match";

/** Every finished language, live or not. */
const LANGUAGES: { code: string; name: string }[] = [
  { code: "en", name: "English" },
  { code: "es", name: "Español" },
  { code: "zh", name: "简体中文" },
  { code: "vi", name: "Tiếng Việt" },
];

const FILES = import.meta.glob<{ default: Dictionary }>("./lang/*.json");
const KEY = "fpd_lang";
const LIVE_KEY = "fpd_langs_live"; // the switch as last seen, so a page can open in its language at once
const store = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };
const stored = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const ATTRS = ["placeholder", "title", "aria-label", "alt"];
/** Our own words, even where a member's could stand: pop-up messages, and what is marked data-i18n="ours". */
const OURS = "[data-sonner-toaster],[data-i18n=ours]";
const SKIP = "[translate=no],[contenteditable=true],script,style,textarea,noscript";

let lang = "en";
let translate: ((s: string, own?: boolean, place?: string) => string | null) | null = null;
let observer: MutationObserver | null = null;
const listeners = new Set<() => void>();
const withEnglish = (live: string[]) => LANGUAGES.filter((l) => l.code === "en" || live.includes(l.code));
let offered = withEnglish([]);
/** English and the languages that are switched on. One = no menu. */
export const offeredLanguages = () => offered;
const isOffered = (code: string) => offered.some((l) => l.code === code);

interface Shown { src: string; out: string }
const texts = new WeakMap<Text, Shown>();
const attrs = new WeakMap<Element, Record<string, Shown>>();
const ownValue = new WeakSet<Element>();

/** The English behind what's on screen now: React may have changed it since. */
const sourceOf = (t: Text) => { const s = texts.get(t); return s && s.out === t.data ? s.src : t.data; };
function show(t: Text, src: string, out: string) {
  if (out === src) texts.delete(t); else texts.set(t, { src, out });
  if (t.data !== out) t.data = out;
}

/* React splits "3 files left" into neighbouring text nodes. They are read as
   one sentence so the translation can use its own word order. A text on its
   own may be a member's words, unless it is marked as ours. */
function doTexts(el: Element) {
  const ours = el.closest(OURS) !== null;
  const place = el.closest<HTMLElement>("[data-i18n]")?.dataset.i18n;
  let run: Text[] = [];
  const flush = () => {
    if (!run.length) return;
    const src = run.map(sourceOf);
    const whole = translate && run.length > 1 ? translate(src.join(""), false, place) : null;
    if (whole !== null) run.forEach((t, i) => show(t, src[i], i ? "" : whole));
    // The dot in "3.5" is not a full stop: signs are only read on their own.
    else run.forEach((t, i) => show(t, src[i], (run.length > 1 && src[i].trim().length < 2 ? null : translate?.(src[i], !ours, place)) ?? src[i]));
    run = [];
  };
  if (el.tagName === "OPTION") keepOptionValue(el as HTMLOptionElement);
  for (let n = el.firstChild; n; n = n.nextSibling) { if (n.nodeType === 3) run.push(n as Text); else flush(); }
  flush();
}

/* An <option> without a value reports its text as the value. Pin the English
   one, or a translated word would be saved to the member's records. */
function keepOptionValue(o: HTMLOptionElement) {
  if (o.hasAttribute("value") && !ownValue.has(o)) return;
  ownValue.add(o);
  let v = "";
  for (let n = o.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) v += sourceOf(n as Text);
  o.setAttribute("value", v.replace(/\s+/g, " ").trim());
}

function doAttrs(el: Element) {
  for (const a of ATTRS) {
    const now = el.getAttribute(a);
    if (now === null) continue;
    const kept = attrs.get(el) ?? {}, s = kept[a];
    const src = s && s.out === now ? s.src : now;
    // aria-labels are ours; a tooltip may be a member's own title.
    const out = translate?.(src, a !== "aria-label" && !el.matches("[data-i18n=ours]")) ?? src;
    if (out === src) delete kept[a]; else kept[a] = { src, out };
    attrs.set(el, kept);
    if (out !== now) el.setAttribute(a, out);
  }
}

/* The page's own translate="no" wins over everything inside it. A text box
   still gets its placeholder translated, never its contents. */
const skipped = (el: Element) => el.closest(SKIP) !== null;
function walk(root: Element) {
  if (root.closest("[translate=no],[contenteditable=true]")) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) => (n as Element).matches("[translate=no],[contenteditable=true],script,style") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  for (let n: Node | null = root; n; n = w.nextNode()) {
    const el = n as Element;
    doAttrs(el);
    if (el.tagName !== "TEXTAREA") doTexts(el);
  }
}

function start() {
  if (observer) return;
  observer = new MutationObserver((list) => {
    const parents = new Set<Element>(), added = new Set<Element>(), attr = new Set<Element>();
    for (const m of list) {
      if (m.type === "attributes") attr.add(m.target as Element);
      else if (m.type === "characterData") { if (m.target.parentElement) parents.add(m.target.parentElement); }
      else {
        parents.add(m.target as Element);
        m.addedNodes.forEach((n) => { if (n.nodeType === 1) added.add(n as Element); });
      }
    }
    added.forEach((el) => { if (el.isConnected) walk(el); });
    parents.forEach((el) => { if (el.isConnected && !skipped(el)) doTexts(el); });
    attr.forEach((el) => { if (el.isConnected && !el.closest("[translate=no]")) doAttrs(el); });
    observer!.takeRecords(); // our own changes
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

/* The browser's own pop-ups are outside the page. */
for (const k of ["confirm", "alert", "prompt"] as const) {
  if (typeof window === "undefined") break;
  const native = window[k].bind(window) as (m?: string, d?: string) => unknown;
  (window as unknown as Record<string, unknown>)[k] = (m?: string, ...rest: string[]) => native(tr(m ?? ""), ...rest);
}

/** For text that never reaches the page as English (the guides, pop-ups). */
export const tr = (s: string): string => translate?.(s) ?? s.split("\n").map((l) => translate?.(l) ?? l).join("\n");
export const currentLanguage = () => lang;
let picked = false;
/** True once someone used the language menu since the page was opened. */
export const languagePicked = () => picked;
/** The choice is on the account now; the next person here has their own. */
export const forgetPick = () => { picked = false; };
/** The language menu: the person's own choice. */
export const pickLanguage = async (code: string) => { const before = picked; picked = true; const ok = await setLanguage(code); if (!ok) picked = before; return ok; };
export const subscribeLanguage = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export async function setLanguage(code: string, remember = true): Promise<boolean> {
  const file = FILES[`./lang/${code}.json`];
  if (code !== "en" && (!file || !isOffered(code))) return false;
  try {
    translate = code === "en" ? null : createTranslator(code, (await file()).default);
  } catch {
    return false; // offline before the language was ever loaded
  }
  lang = code;
  document.documentElement.lang = code === "zh" ? "zh-Hans" : code; // picks the right Chinese letter shapes
  if (remember) store(KEY, code);
  if (translate) start();
  walk(document.body);
  if (!translate) { observer?.disconnect(); observer = null; }
  listeners.forEach((fn) => fn());
  return true;
}

/** "es-MX" → "es": the browser's name for a language, as ours. */
const known = (l: string) => offered.find((x) => x.code.toLowerCase() === l.toLowerCase())?.code
  ?? offered.find((x) => x.code.split("-")[0].toLowerCase() === l.split("-")[0].toLowerCase())?.code;

/** The language chosen last time, else the browser's own; English while it is switched off. */
function wanted(): string {
  const last = stored(KEY);
  if (last) return isOffered(last) ? last : "en";
  return (navigator.languages ?? [navigator.language]).map(known).find(Boolean) ?? "en";
}

/** What /public/platform says is switched on. A language that was switched off
 *  goes back to English; the person's choice is kept for when it returns. */
export async function setLiveLanguages(codes: unknown): Promise<void> {
  const live = Array.isArray(codes) ? codes.filter((c) => typeof c === "string") : [];
  store(LIVE_KEY, live.join(","));
  const next = withEnglish(live);
  if (next.map((l) => l.code).join() === offered.map((l) => l.code).join()) return;
  offered = next;
  const want = isOffered(lang) && lang !== "en" ? lang : wanted();
  if (want === lang || !(await setLanguage(want, false))) listeners.forEach((fn) => fn());
}

/** Before the first screen. */
export async function initLanguage(): Promise<void> {
  offered = withEnglish((stored(LIVE_KEY) ?? "").split(","));
  const want = wanted();
  // On a very slow connection the page opens in English and switches later.
  if (want !== "en") await Promise.race([setLanguage(want, false), new Promise((r) => setTimeout(r, 4000))]);
}
