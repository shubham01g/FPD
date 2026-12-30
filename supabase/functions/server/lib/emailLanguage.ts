// Writes an email in the reader's language (client 12-30, "finish Spanish").
//
// The templates in email.ts stay in English. A finished email is cut into
// sentences (the text between block tags; <strong> and <a> stay inside their
// sentence as <1>…</1>) and each one is looked up in that language's list
// (emailEs.ts). It is all or nothing: if one sentence has no translation, for
// example because an admin rewrote the template in Admin → Email Templates,
// the email goes out in English rather than half and half.
//
// Names and anything a person wrote are never touched. Values that are ours
// (dates, "Legacy Contact", a plan) are translated by the list's `values`.

export interface EmailLanguage {
  /** [English, translation], with {name} for the parts that vary. */
  rules: [string, string][];
  /** Translates a value by its name in the rule; null = can't, so English is sent. */
  values: Record<string, (value: string) => string | null>;
}

const BLOCK = /<\/?(?:!doctype|html|body|table|tbody|tr|td|th|p|div|h[1-6]|ul|ol|li|br|hr)\b[^>]*>/gi;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** {date2} is a second {date}. */
const kind = (name: string) => name.replace(/\d+$/, "");

export function createEmailTranslator(lang: EmailLanguage) {
  const rules = lang.rules.map(([en, out]) => {
    const names: string[] = [];
    const parts = en.split(/\{(\w+)\}/);
    let re = "^";
    parts.forEach((x, i) => { if (i % 2) { names.push(x); re += "([\\s\\S]+?)"; } else re += escapeRe(x); });
    return { re: new RegExp(re + "$"), names, out, weight: parts.filter((_, i) => i % 2 === 0).join("").length };
  }).sort((a, b) => b.weight - a.weight); // the most specific wording wins

  /** One sentence, or null when the list doesn't have it. */
  function sentence(s: string): string | null {
    for (const r of rules) {
      const m = r.re.exec(s);
      if (!m) continue;
      const v: Record<string, string> = {};
      let ok = true;
      r.names.forEach((n, i) => {
        const x = lang.values[kind(n)] ? lang.values[kind(n)](m[i + 1]) : m[i + 1];
        if (x === null) ok = false; else v[n] = x;
      });
      if (ok) return r.out.replace(/\{(\w+)\}/g, (_, n) => v[n] ?? "");
    }
    return null;
  }

  /** `own`: text people wrote, left as it is. `known`: ready translations. */
  function text(s: string, own: Set<string>, known: Record<string, string>): string | null {
    const t = s.trim();
    if (!t || own.has(t)) return s;
    const [, before, , after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!;
    if (known[t] !== undefined) return before + known[t] + after;
    // Nothing to read: a code, an amount, an address on its own.
    if (!/[A-Za-z]{2}/.test(t.replace(/&\w+;/g, "").replace(/\S+(?:@|:\/\/)\S+/g, ""))) return s;
    const out = sentence(t.replace(/&quot;/g, '"').replace(/\s+/g, " "));
    return out === null ? null : before + out + after;
  }

  /** One run of text with its inline tags. */
  function run(s: string, own: Set<string>, known: Record<string, string>): string | null {
    const tags: string[] = [];
    const stack: number[] = [];
    let flat = s.replace(/<(\/?)[a-z][^>]*>/gi, (tag, close) => {
      if (close) { const n = stack.pop() ?? 0; tags[n * 2 + 1] = tag; return `</${n + 1}>`; }
      const n = tags.length / 2; tags.push(tag, ""); stack.push(n); return `<${n + 1}>`;
    });
    // A tag round the whole run (a button) isn't part of the sentence.
    let before = "", after = "";
    for (let m; (m = /^(\s*<(\d+)>)([\s\S]*)(<\/\2>\s*)$/.exec(flat));) { before += m[1]; flat = m[3]; after = m[4] + after; }
    const out = text(flat, own, known);
    return out === null ? null
      : (before + out + after).replace(/<(\/?)(\d+)>/g, (_, close, n) => tags[(Number(n) - 1) * 2 + (close ? 1 : 0)] ?? "");
  }

  /** Every sentence of `html` that has no translation goes into `missing`. */
  function html(body: string, own: Set<string>, known: Record<string, string>, missing: string[]): string {
    const put = (s: string) => { const x = run(s, own, known); if (x === null) { missing.push(s.trim().replace(/\s+/g, " ")); return s; } return x; };
    let out = "", at = 0;
    for (const m of body.matchAll(BLOCK)) { out += put(body.slice(at, m.index)) + m[0]; at = m.index! + m[0].length; }
    return out + put(body.slice(at));
  }

  return { html, sentence: (s: string) => sentence(s.trim().replace(/\s+/g, " ")) };
}
