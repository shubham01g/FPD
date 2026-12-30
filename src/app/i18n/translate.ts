/* Shows the whole site in another language (client 12-30, item 2).

   The app is written in English. This swaps the English text on the page for
   the translation in lang/<code>.json, in the browser, as React draws it.
   Nothing on the page is ever sent anywhere, so what members keep in their
   vault stays private, and text without a translation simply stays English.

   Left alone: anything inside translate="no", text boxes, and the words
   members type. Legal documents and consent wording stay in English because
   that is the text people agree to (see LegalLanguageNote).

   A new language = one more file in lang/ plus a line in LANGUAGES. */
import { createTranslator, type Dictionary } from "./match";

export const LANGUAGES: { code: string; name: string }[] = [
  { code: "en", name: "English" },
  { code: "es", name: "Español" },
];

const FILES = import.meta.glob<{ default: Dictionary }>("./lang/*.json");
const KEY = "fpd_lang";
const ATTRS = ["placeholder", "title", "aria-label", "alt"];
const SKIP = "[translate=no],[contenteditable=true],script,style,textarea,noscript";

let lang = "en";
let translate: ((s: string, own?: boolean) => string | null) | null = null;
let observer: MutationObserver | null = null;
const listeners = new Set<() => void>();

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
   own may be a member's words; the pop-up messages are always ours. */
function doTexts(el: Element) {
  const ours = el.closest("[data-sonner-toaster]") !== null;
  let run: Text[] = [];
  const flush = () => {
    if (!run.length) return;
    const src = run.map(sourceOf);
    const whole = translate && run.length > 1 ? translate(src.join("")) : null;
    if (whole !== null) run.forEach((t, i) => show(t, src[i], i ? "" : whole));
    else run.forEach((t, i) => show(t, src[i], translate?.(src[i], !ours) ?? src[i]));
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
    const out = translate?.(src, a !== "aria-label") ?? src;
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
export const subscribeLanguage = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export async function setLanguage(code: string, remember = true): Promise<boolean> {
  const file = FILES[`./lang/${code}.json`];
  if (code !== "en" && !file) return false;
  try {
    translate = code === "en" ? null : createTranslator(code, (await file()).default);
  } catch {
    return false; // offline before the language was ever loaded
  }
  lang = code;
  document.documentElement.lang = code;
  if (remember) try { localStorage.setItem(KEY, code); } catch { /* private window */ }
  if (translate) start();
  walk(document.body);
  if (!translate) { observer?.disconnect(); observer = null; }
  listeners.forEach((fn) => fn());
  return true;
}

/** Before the first screen: the language chosen last time, else the browser's own. */
export async function initLanguage(): Promise<void> {
  let want: string | null = null;
  try { want = localStorage.getItem(KEY); } catch { /* private window */ }
  want ??= (navigator.languages ?? [navigator.language]).map((l) => l.slice(0, 2).toLowerCase()).find((l) => LANGUAGES.some((x) => x.code === l)) ?? "en";
  // On a very slow connection the page opens in English and switches later.
  if (want !== "en") await Promise.race([setLanguage(want, false), new Promise((r) => setTimeout(r, 4000))]);
}
