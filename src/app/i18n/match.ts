/* Finds the translation of one piece of on-screen text (client 12-30, item 2).

   A language file maps the English text to the translation. {0}, {1}… stand
   for values: "Expires {0}" matches "Expires May 1, 2027".

   Where the wording depends on a number, the translation gives every form the
   language has (ICU style, Intl.PluralRules decides):
     "{0} file{1}": "{0} {0, plural, one {archivo} other {archivos}}"

   An English word that needs different translations is told apart by a place:
   "Approved@@claim" is used inside an element with data-i18n="claim", and
   "Approved" everywhere else.

   Pure TypeScript, covered by match.test.ts. The server translates emails with
   a copy of this file (npm run i18n:sync). */

export type Dictionary = Record<string, string>;

/* One-word labels that are also people's names. A contact called "Will" must
   never show up as "Testamento", so these stay in English. */
const NAMES = new Set(["Will", "Grace", "Mark", "Rose", "Faith", "Hope", "Bill", "Art", "Joy", "Dawn", "Frank", "Grant", "Chase", "Drew", "Pat", "Sue", "Guy", "Carol", "Olive", "Ruby", "Violet", "Summer", "Autumn", "Miles", "Rich", "Victor", "Major", "Angel", "Destiny", "Heather", "Holly", "Ivy", "Lily", "Daisy", "Pearl", "Amber", "Crystal", "Ginger", "Sky", "Star", "Rusty", "Buddy", "Bud", "Cliff", "Dean", "Duke", "Earl", "King", "Prince", "Buck", "Skip", "Rob", "Pierce", "Page", "Penny", "Robin", "Hunter", "Mason", "Carter", "Taylor", "Cooper", "Baker", "Cook", "Fisher"]);

/* Our own names, the same in every language: "{0} plan" may use them. */
const OURS = new Set(["Starter", "Foundation", "Legacy Archive", "Legacy Pro", "Legacy Vault", "White Glove", "Vital Clone", "Didit", "Stripe", "PayPal", "Final Pass Down"]);

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MON = "(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?";
const DATE = new RegExp(`^(?:(Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*,? )?${MON} (\\d{1,2})(?:,? (\\d{4}))?((?:,? (?:at )?|, )\\d{1,2}:\\d{2}(?::\\d{2})? ?[AP]M)?$`);
const MONTH_YEAR = new RegExp(`^${MON} (\\d{4}|'?\\d{2})$`);

/* Short notices of ours that carry a person's name. */
const NOTICES = new Set(["{0} is verified"]);

const PLURAL = /\{(\d+), plural,((?:\s*[a-z]+ \{[^{}]*\})+)\s*\}/g;
/** The plural blocks of a translation: which value decides, and the wording per form. */
export function pluralsIn(out: string): { value: number; forms: Record<string, string> }[] {
  return [...out.matchAll(PLURAL)].map((m) => ({
    value: Number(m[1]), forms: Object.fromEntries([...m[2].matchAll(/([a-z]+) \{([^{}]*)\}/g)].map((f) => [f[1], f[2]])),
  }));
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/* Chinese and Japanese: signs are full width and there is no space next to one of their characters. */
const TIGHT = /^(zh|ja)\b/;
/** Times on the 24-hour clock. */
const CLOCK24 = /^(zh|ja|vi)\b/;
/** Vietnamese: a month is always written out ("18 tháng 7, 2027"), in lower case inside a sentence. */
const SPELLED = /^vi\b/;
const CJK = "[\\u2018-\\u201d\\u3000-\\u303f\\u3040-\\u30ff\\u4e00-\\u9fff\\uff00-\\uffef]";
const CJK_FIRST = new RegExp("^" + CJK), CJK_LAST = new RegExp(CJK + "$");
/** A value, with the spaces that set it apart from the characters around it ("将于 {0} 续订"). */
const VALUE_CJK = new RegExp(`((?<=${CJK}) |)\\{(\\d+)\\}( (?=${CJK})|)`, "g");
const WIDE: Record<string, string> = { ":": "：", ",": "，", ";": "；" };
/** A sign on its own, after a name in bold or between links ("Terms, Privacy"). */
const ALONE: Record<string, string> = { ".": "。", ",": "、", ":": "：", "?": "？" };

const isUpper = (s: string) => s === s.toUpperCase() && s !== s.toLowerCase();

/* weak: so little fixed text ("Open {0}") that a member's own words could match. */
interface Pattern { re: RegExp; order: number[]; out: string; counts: number[]; weight: number; weak: boolean }

export function createTranslator(lang: string, dict: Dictionary) {
  const tight = TIGHT.test(lang), clock24 = CLOCK24.test(lang), spelled = SPELLED.test(lang);
  const exact = new Map<string, string>();
  const lower = new Map<string, string>();
  const mixed = new Set<string>(); // keys of `lower` not taken from a label in capitals
  const byStart = new Map<string, Pattern[]>();
  const byEnd = new Map<string, Pattern[]>();
  const loose: Pattern[] = [];
  const firstWord = (s: string) => /^[^\s{]+(?=\s)/.exec(s)?.[0] ?? null;
  const lastWord = (s: string) => /(?<=\s)[^\s}]+$/.exec(s)?.[0] ?? null;
  const push = (m: Map<string, Pattern[]>, k: string, p: Pattern) => { const l = m.get(k); if (l) l.push(p); else m.set(k, [p]); };

  for (const [en, out] of Object.entries(dict)) {
    if (en.includes("@@")) { exact.set(en, out); continue; }
    if (!/\{\d+\}/.test(en)) {
      if (NAMES.has(en)) continue;
      exact.set(en, out);
      const k = en.toLowerCase();
      // A label we only have in capitals must not give capitals to "service".
      if (!isUpper(en)) { if (!mixed.has(k)) lower.set(k, out); mixed.add(k); }
      else if (!lower.has(k)) lower.set(k, out);
      continue;
    }
    const order: number[] = [];
    const parts = en.split(/\{(\d+)\}/);
    let src = "^";
    parts.forEach((p, i) => {
      if (i % 2 === 0) { src += escapeRe(p); return; }
      order.push(Number(p));
      // "{0}s ago" and "{0}mo left" follow a number: "3 weeks ago" is not "3 week" + "s ago".
      src += /^(s|d|mo)\b/.test(parts[i + 1]) && !/[A-Za-z]s$/.test(en) && !/s (added|·)/.test(en) ? "([\\d.,]+)" : "([\\s\\S]*?)";
    });
    const fixed = parts.filter((_, i) => i % 2 === 0).join("");
    const p: Pattern = { re: new RegExp(src + "$"), order, out, counts: pluralsIn(out).map((x) => x.value), weight: fixed.length, weak: !NOTICES.has(en) && fixed.replace(/[^A-Za-z]/g, "").length <= 12 && !/["?:;,($%·—→#]/.test(fixed) };
    const a = firstWord(en), z = lastWord(en);
    if (a) push(byStart, a, p); else if (z) push(byEnd, z, p); else loose.push(p);
  }
  // The most specific wording wins.
  for (const l of [...byStart.values(), ...byEnd.values(), loose]) l.sort((x, y) => y.weight - x.weight);

  const before = (out: string) => tight && CJK_FIRST.test(out) ? "" : " ", after = (out: string) => tight && CJK_LAST.test(out) ? "" : " ";

  const rules = new Intl.PluralRules(lang);
  const formFor = (x: string) => { const n = /\d/.test(x) ? Number(x.replace(/[,\s]/g, "")) : NaN; return Number.isFinite(n) ? rules.select(n) : "other"; };
  /** Puts the values into a translation. `raw` holds them as they were in English. */
  const write = (out: string, v: Record<number, string>, raw: Record<number, string>) => out
    .replace(PLURAL, (block) => { const { value, forms } = pluralsIn(block)[0]; return forms[formFor(raw[value] ?? "")] ?? forms.other ?? ""; })
    .replace(tight ? VALUE_CJK : /()\{(\d+)\}()/g, (_, a, n, z) => {
      const x = v[Number(n)] ?? "";
      return (tight && CJK_FIRST.test(x) ? "" : a) + x + (tight && CJK_LAST.test(x) ? "" : z);
    });

  const names = (o: Intl.DateTimeFormatOptions, d: Date) => new Intl.DateTimeFormat(lang, o).format(d);
  const inSentence = (s: string) => spelled ? s.charAt(0).toLowerCase() + s.slice(1) : s;
  const calendar = new Map<string, string>(); // months and weekdays as written inside a sentence
  MONTHS.forEach((m, i) => {
    const d = new Date(2026, i, 1);
    const inside = inSentence(names({ month: tight ? "short" : "long" }, d)); // "12月", not "十二月"
    calendar.set(m, inside);
    if (m !== "May") calendar.set(m.slice(0, 3), inside);
    if (!exact.has(m)) exact.set(m, names({ month: "long" }, d));
    if (m !== "May" && !exact.has(m.slice(0, 3))) exact.set(m.slice(0, 3), names({ month: "short" }, d));
  });
  DAYS.forEach((w, i) => {
    const d = new Date(2026, 1, 1 + i); // 1 Feb 2026 is a Sunday
    calendar.set(w, inSentence(names({ weekday: "long" }, d)));
    if (!exact.has(w)) exact.set(w, names({ weekday: "long" }, d));
    if (!exact.has(w.slice(0, 3))) exact.set(w.slice(0, 3), names({ weekday: "short" }, d));
  });

  /** "3:00 PM" is "15:00" in Chinese and Vietnamese. */
  const clock = (s: string) => !clock24 ? s : s.replace(/(\d{1,2})(:\d{2}(?::\d{2})?) ?([AP])M$/, (_, h, rest, half) => String(Number(h) % 12 + (half === "P" ? 12 : 0)).padStart(2, "0") + rest);

  function date(s: string): string | null {
    if (isUpper(s) && /[A-Z]{3}/.test(s)) // "WEDNESDAY, DECEMBER 30"
      return date(s.replace(/[A-Z]{3,}/g, (w) => w[0] + w.slice(1).toLowerCase()))?.toUpperCase() ?? null;
    if (clock24 && /^\d{1,2}:\d{2}(:\d{2})? ?[AP]M$/.test(s)) return clock(s);
    const range = /^(\S+ \d{1,2}(?:, \d{4})?) – (\S+ \d{1,2}(?:, \d{4})?)$/.exec(s); // "Nov 29 – Dec 5"
    if (range) { const a = date(range[1]), b = date(range[2]); return a && b ? `${a} – ${b}` : null; }
    let m = DATE.exec(s);
    if (m) {
      const i = MONTHS.findIndex((x) => x.startsWith(m![2].slice(0, 3)));
      const long = spelled || MONTHS.some((x) => s.includes(x) && x !== "May");
      const d = new Date(m[4] ? Number(m[4]) : 2028, i, Number(m[3])); // 2028 has a 29 Feb
      const day = names({ day: "numeric", month: long ? "long" : "short", ...(m[4] ? { year: "numeric" } : {}) }, d);
      const wd = m[1] ? exact.get(spelled ? DAYS.find((x) => x.startsWith(m![1]))! : m[1]) ?? "" : "";
      const time = m[5] ? (tight ? " " : ", ") + clock(m[5].replace(/^[, ]+(at )?/, "")) : "";
      if (tight) return day + wd + time;
      return (wd ? wd + ", " : "") + day + time;
    }
    m = MONTH_YEAR.exec(s);
    if (!m) return null;
    const i = MONTHS.findIndex((x) => x.startsWith(m![1].slice(0, 3)));
    return m[2].length === 4 ? names({ month: spelled || MONTHS.some((x) => s.includes(x)) ? "long" : "short", year: "numeric" }, new Date(Number(m[2]), i, 1)) : null;
  }

  function direct(s: string): string | null {
    const hit = exact.get(s);
    if (hit !== undefined) return hit;
    if (NAMES.has(s)) return null;
    // Labels the code upper- or lower-cases itself.
    if (s.length > 2 && (isUpper(s) || s === s.toLowerCase())) {
      const l = lower.get(s.toLowerCase());
      if (l !== undefined) return isUpper(s) ? l.toUpperCase() : mixed.has(s) ? l.charAt(0).toLowerCase() + l.slice(1) : l.toLowerCase();
    }
    return date(s);
  }

  /** The most specific sentence that fits, however it starts or ends. */
  function pattern(s: string, own: boolean, depth = 0): string | null {
    let best: { weight: number; text: string } | null = null;
    const lists = [byStart.get(firstWord(s) ?? ""), byEnd.get(lastWord(s) ?? ""), loose];
    for (const list of lists) for (const p of list ?? []) {
      if (best && p.weight <= best.weight) break;
      const m = p.re.exec(s);
      if (!m) continue;
      const v: Record<number, string> = {}, raw: Record<number, string> = {};
      let words = false; // a value that isn't a number, a date or one of our words
      p.order.forEach((n, i) => {
        const x = m[i + 1], word = x.trim();
        let known = word ? direct(word) : null;
        // An ending the code adds (" by May 1") is ours, not a member's words.
        if (known === null && depth < 2 && (/^[\s,.;:(·—]/.test(x) || /^\d+ \w+ ago$/.test(word)) && /[A-Za-z]{2}/.test(x)) known = phrase(word, true, depth + 1);
        if (known === null && !OURS.has(x.trim()) && /[A-Za-z]{2}/.test(x.replace(/\d\s?(KB|MB|GB|TB)\b/g, ""))) words = true;
        // Spanish says "cada lunes", but "Lunes" on its own in a list.
        if (known === null && lang !== "en" && /^\d{1,2}(st|nd|rd|th)$/.test(word)) known = word.replace(/\D/g, ""); // "the 15th"
        if (known && !p.out.startsWith(`{${n}}`)) known = calendar.get(word) ?? known;
        v[n] = known ? (/^\s/.test(x) ? before(known) : "") + known + (/\s$/.test(x) ? after(known) : "") : x;
        raw[n] = x;
      });
      // A number decides the wording, so it must be one: not "Updated 3" in "Updated 3 weeks ago".
      if (p.counts.some((n) => /[A-Za-z]{3}/.test(raw[n] ?? ""))) continue;
      // "{0} by {1}" is for names: never let it cut a whole sentence in two.
      if (p.weak && words && (own || Object.values(raw).some((x) => x.trim().split(" ").length > 8))) continue;
      best = { weight: p.weight, text: write(p.out, v, raw) };
      break;
    }
    return best?.text ?? null;
  }

  /** "Approved" (or "APPROVED") where the page says which meaning it has. */
  function inPlace(s: string, place: string): string | null {
    const hit = exact.get(`${s}@@${place}`);
    if (hit !== undefined) return hit;
    if (!isUpper(s) && s !== s.toLowerCase()) return null;
    const up = exact.get(`${s.charAt(0).toUpperCase()}${s.slice(1).toLowerCase()}@@${place}`);
    return up === undefined ? null : isUpper(s) ? up.toUpperCase() : up.toLowerCase();
  }

  /** "Label:", "✓ Label", "Label →", "6. Label" are the label with signs around it. */
  function phrase(core: string, own: boolean, depth = 0): string | null {
    const m = /^((?:\d+[.)] )?[^A-Za-z0-9]*)([\s\S]*?)([^A-Za-z0-9)%!?.]*)$/.exec(core);
    const inside = m && (m[1] || m[3]) && m[2] ? m : null;
    const around = (s: string | null) => (s === null ? null : inside![1] + s + (tight ? inside![3].replace(/^[:,;]/, (c) => WIDE[c]) : inside![3]));
    return direct(core) ?? (inside && around(direct(inside[2]))) ?? pattern(core, own, depth) ?? (inside && around(pattern(inside[2], own, depth)));
  }

  /** Keeps the spaces around the text, but never one before a comma or a full stop. */
  const spaced = (text: string, out: string) => (/^\s/.test(text) && !/^[.,;:!?)]/.test(out) ? before(out) : "") + out + (/\s$/.test(text) ? after(out) : "");

  const memo = new Map<string, string | null>();
  /** The translation, or null when there is none. Spaces around the text are
      kept. `own`: this may be something a member wrote (a note called "Open
      house"), so a short pattern like "Open {0}" must not touch it.
      `place`: the data-i18n the text stands in, for words with two meanings. */
  return function translate(text: string, own = false, place = ""): string | null {
    const core = text.replace(/\s+/g, " ").trim();
    if (tight && ALONE[core]) return ALONE[core];
    if (core.length < 2 || core.length > 4000 || !/[A-Za-z]{2}/.test(core)) return null;
    if (place) {
      const there = inPlace(core, place);
      if (there !== null) return spaced(text, there);
    }
    const key = (own ? "1" : "0") + core;
    let out = memo.get(key);
    if (out === undefined) {
      out = phrase(core, own);
      if (memo.size > 5000) memo.clear();
      memo.set(key, out);
    }
    if (out === null) return null;
    return spaced(text, out);
  };
}
