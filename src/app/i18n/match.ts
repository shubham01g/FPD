/* Finds the translation of one piece of on-screen text (client 12-30, item 2).

   A language file maps the English text to the translation. {0}, {1}… stand
   for values: "Expires {0}" matches "Expires May 1, 2027". Pure TypeScript,
   covered by match.test.ts. */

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

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isUpper = (s: string) => s === s.toUpperCase() && s !== s.toLowerCase();

/* weak: so little fixed text ("Open {0}") that a member's own words could match. */
interface Pattern { re: RegExp; order: number[]; out: string; weight: number; weak: boolean }

export function createTranslator(lang: string, dict: Dictionary) {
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
    parts.forEach((p, i) => { if (i % 2) { order.push(Number(p)); src += "([\\s\\S]*?)"; } else src += escapeRe(p); });
    const fixed = parts.filter((_, i) => i % 2 === 0).join("");
    const p: Pattern = { re: new RegExp(src + "$"), order, out, weight: fixed.length, weak: !NOTICES.has(en) && fixed.replace(/[^A-Za-z]/g, "").length <= 12 && !/["?:;,($%·—→#]/.test(fixed) };
    const a = firstWord(en), z = lastWord(en);
    if (a) push(byStart, a, p); else if (z) push(byEnd, z, p); else loose.push(p);
  }
  // The most specific wording wins.
  for (const l of [...byStart.values(), ...byEnd.values(), loose]) l.sort((x, y) => y.weight - x.weight);

  const names = (o: Intl.DateTimeFormatOptions, d: Date) => new Intl.DateTimeFormat(lang, o).format(d);
  MONTHS.forEach((m, i) => {
    const d = new Date(2026, i, 1);
    if (!exact.has(m)) exact.set(m, names({ month: "long" }, d));
    if (m !== "May" && !exact.has(m.slice(0, 3))) exact.set(m.slice(0, 3), names({ month: "short" }, d));
  });
  DAYS.forEach((w, i) => {
    const d = new Date(2026, 1, 1 + i); // 1 Feb 2026 is a Sunday
    if (!exact.has(w)) exact.set(w, names({ weekday: "long" }, d));
    if (!exact.has(w.slice(0, 3))) exact.set(w.slice(0, 3), names({ weekday: "short" }, d));
  });

  function date(s: string): string | null {
    let m = DATE.exec(s);
    if (m) {
      const i = MONTHS.findIndex((x) => x.startsWith(m![2].slice(0, 3)));
      const long = MONTHS.some((x) => s.includes(x) && x !== "May");
      const d = new Date(m[4] ? Number(m[4]) : 2028, i, Number(m[3])); // 2028 has a 29 Feb
      const day = names({ day: "numeric", month: long ? "long" : "short", ...(m[4] ? { year: "numeric" } : {}) }, d);
      const wd = m[1] ? exact.get(m[1]) ?? "" : "";
      const time = m[5] ? ", " + m[5].replace(/^[, ]+(at )?/, "") : "";
      return (wd ? wd + ", " : "") + day + time;
    }
    m = MONTH_YEAR.exec(s);
    if (!m) return null;
    const i = MONTHS.findIndex((x) => x.startsWith(m![1].slice(0, 3)));
    return m[2].length === 4 ? names({ month: MONTHS.some((x) => s.includes(x)) ? "long" : "short", year: "numeric" }, new Date(Number(m[2]), i, 1)) : null;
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

  function pattern(s: string, own: boolean): string | null {
    const lists = [byStart.get(firstWord(s) ?? ""), byEnd.get(lastWord(s) ?? ""), loose];
    for (const list of lists) for (const p of list ?? []) {
      const m = p.re.exec(s);
      if (!m) continue;
      const v: Record<number, string> = {};
      let words = false; // a value that isn't a number, a date or one of our words
      p.order.forEach((n, i) => {
        const x = m[i + 1], known = x.trim() ? direct(x.trim()) : null;
        if (known === null && !OURS.has(x.trim()) && /[A-Za-z]{2}/.test(x.replace(/\d\s?(KB|MB|GB|TB)\b/g, ""))) words = true;
        v[n] = known || x;
      });
      if (own && p.weak && words) continue;
      return p.out.replace(/\{(\d+)\}/g, (_, n) => v[Number(n)] ?? "");
    }
    return null;
  }

  const memo = new Map<string, string | null>();
  /** The translation, or null when there is none. Spaces around the text are
      kept. `own`: this may be something a member wrote (a note called "Open
      house"), so a short pattern like "Open {0}" must not touch it. */
  return function translate(text: string, own = false): string | null {
    const core = text.replace(/\s+/g, " ").trim();
    if (core.length < 2 || core.length > 4000 || !/[A-Za-z]{2}/.test(core)) return null;
    const key = (own ? "1" : "0") + core;
    let out = memo.get(key);
    if (out === undefined) {
      // "Label:", "✓ Label", "Label →", "6. Label"
      const m = /^((?:\d+[.)] )?[^A-Za-z0-9]*)([\s\S]*?)([^A-Za-z0-9)%!?.]*)$/.exec(core);
      const inside = m && (m[1] || m[3]) && m[2] ? m : null;
      const around = (s: string | null) => (s === null ? null : inside![1] + s + inside![3]);
      out = direct(core) ?? (inside && around(direct(inside[2]))) ?? pattern(core, own) ?? (inside && around(pattern(inside[2], own)));
      if (memo.size > 5000) memo.clear();
      memo.set(key, out);
    }
    if (out === null) return null;
    return (/^\s/.test(text) ? " " : "") + out + (/\s$/.test(text) ? " " : "");
  };
}
