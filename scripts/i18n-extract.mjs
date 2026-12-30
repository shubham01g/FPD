/* Finds the English text the site can show, so every language file can be
   checked against it (client 12-30, item 2).

     npm run i18n:check                       what each language is missing (fails if anything is)
     node scripts/i18n-extract.mjs --list     every string, grouped by file (JSON)

   A string is keyed the way src/app/i18n/translate.ts sees it on the page: one
   run of neighbouring text, spaces collapsed, with {0}, {1}… where a value is
   put in. When the code chooses words inside a sentence (`file${n === 1 ? "" :
   "s"}`), every whole sentence it can make is its own string: "{0} file" and
   "{0} files". No language is ever asked to translate half a sentence.
   Text inside [translate="no"], legal documents and consent wording is
   left out on purpose: those stay in English. So do the strings listed in
   i18n-keep.json (brand names, units, code samples). A word that only happens
   to be the same in one language ("Total" in Spanish) belongs in that
   language's file, or the next language would never be asked for it. */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const SKIP = [/app[\\/]legal[\\/]/, /[\\/]guides[\\/]/, /[\\/]i18n[\\/](match|translate)/, /\.test\.ts$/, /[\\/]imports[\\/]/, /components[\\/]ui[\\/]/, /(xlsx|docxPreview|vaultExport|contactExport|vaultCrypto)\.tsx?$/];

/* Attributes and object keys whose text is never shown. */
const CODE_KEYS = new Set(("className class id key htmlFor href src type role rel target method accept autoComplete inputMode color background " +
  "backgroundColor border borderColor borderRadius fontFamily fontSize fontWeight letterSpacing padding margin width height display position " +
  "overflow transition transform boxShadow cursor flex gridTemplateColumns gridColumn gap inset zIndex opacity viewBox d fill stroke path to page icon tone variant size " +
  "as rowKey storageKey bucket table column mode dataKey accent gradient bg fg glow tint ring textTransform whiteSpace textOverflow lineHeight minWidth maxWidth " +
  "minHeight maxHeight textAlign alignItems justifyContent flexDirection flexWrap flexShrink objectFit animation filter backdropFilter WebkitBackdropFilter outline userSelect " +
  "pointerEvents verticalAlign dedupeKey action_type slug sku env importPath locale timeZone currency style " +
  "fontStyle textDecoration wordBreak overflowWrap content backgroundImage backgroundClip WebkitTextFillColor WebkitBackgroundClip borderTop borderBottom borderLeft borderRight " +
  "strokeDasharray strokeWidth scrollBehavior touchAction resize appearance colorScheme accentColor marginTop marginBottom marginLeft marginRight dateStyle timeStyle credentials cache").split(" "));
const CODE_CALLS = /^(?:getItem|setItem|removeItem|querySelector(?:All)?|getElementById|createElement|addEventListener|removeEventListener|from|select|eq|neq|in|order|is|rpc|invoke|channel|on|not|or|ilike|like|import|require|test|startsWith|endsWith|includes|indexOf|split|join|replace|replaceAll|match|getContext|append|set|get|del|delete|has|log|warn|error_|navigate|onNavigate|goTo|padStart|toLocaleDateString|toLocaleString|toLocaleTimeString|dispatchEvent|CustomEvent|Event|RegExp|getAttribute|setAttribute|closest|matchMedia|localeCompare|useState_|lazy|URL|put|post|patch|upload|openPage|setPage)$/;

/* Only files the app really loads, followed from main.tsx. */
const files = [];
(function follow(p, seen) {
  if (seen.has(p)) return;
  seen.add(p);
  if (!SKIP.some((r) => r.test(p))) files.push(p);
  for (const [, rel] of readFileSync(p, "utf8").matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g)) {
    const base = join(dirname(p), rel);
    const hit = [base, base + ".tsx", base + ".ts", join(base, "index.ts"), join(base, "index.tsx")].find((x) => /\.tsx?$/.test(x) && existsSync(x));
    if (hit) follow(hit, seen);
  }
})(join(SRC, "main.tsx"), new Set());

export const clean = (s) => s.replace(/\s+/g, " ").trim();

/** Would a person read this? */
function isText(s) {
  if (/^e\.g\. /.test(s)) return true;
  if (!/[A-Za-z]{2}/.test(s.replace(/\{\d+\}/g, ""))) return false;
  if (/^(https?:|\/|#|\.\S*$|data:|mailto:|sms:|tel:|--|var\(|rgba?\(|linear-gradient|radial-gradient|@|\{\d+\}[/?#]\S*$)/.test(s)) return false;
  if (/^[a-z0-9_.:/\-{}]+$/.test(s)) return false;                                   // slugs, keys, single lowercase words
  if (/^[a-z]+[A-Z][A-Za-z0-9]*$/.test(s)) return false;                             // camelCase
  if (/^[A-Z0-9]+(_[A-Z0-9]+)+$/.test(s)) return false;                              // CONSTANTS
  if (/(^|\s)(flex|inline-flex|grid|p[xytblr]?-\d|m[xytblr]?-\d|rounded(-\w+)?|items-center|text-(xs|sm|lg|xl|\[)|font-(bold|semibold|medium)|w-full|absolute|relative|sm:\S+|md:\S+|lg:\S+)(\s|$)/.test(s) && !/[A-Z]/.test(s)) return false;
  if (/^-?[\d.]+(px|rem|vh|vw|%)( [^\s]+)*$/.test(s) && !/[A-Z]| per /.test(s)) return false;
  if (/^(\d+px|0) /.test(s) || /(rgba?\(|cubic-bezier|calc\(|minmax\(|repeat\(|\d+(px|deg|ms)\b)/.test(s)) return false;
  if (/^[\w.+-]+@[\w.-]+$/.test(s) || /^[\w-]+\.(com|org|png|webp|pdf|csv|json|xlsx)$/.test(s)) return false;
  if (/^M?-?\d[\d.\s,-]*$/.test(s) || /^M\d/.test(s)) return false;
  if (/^(application|image|text|audio|video)\/|^\.\w+(,\.\w+)*$/.test(s)) return false;
  return true;
}

/* Every version of a sentence the code can make. DYN stands for a value. */
const DYN = "\u0001", MOST = 32;
const letters = (s) => /[A-Za-z]/.test(s);
function versions(n) {
  const cross = (a, b) => a.flatMap((x) => b.map((y) => x + y));
  const some = (l) => { const u = [...new Set(l)]; return u.length > MOST ? [DYN] : u; };
  switch (n?.type) {
    case "StringLiteral": return [n.value];
    case "NumericLiteral": return [String(n.value)];
    case "TemplateLiteral": return n.quasis.reduce((acc, q, i) => { const r = cross(acc, [q.value.cooked ?? ""]); return n.expressions[i] ? cross(r, versions(n.expressions[i])) : r; }, [""]);
    case "ConditionalExpression": {
      const both = [...versions(n.consequent), ...versions(n.alternate)];
      return both.some((s) => letters(s)) ? some(both) : [DYN];
    }
    case "LogicalExpression":
      if (n.operator === "&&") return some([...versions(n.right), ""]);
      return some([...versions(n.left), ...versions(n.right).filter(letters)]);
    case "BinaryExpression":
      if (n.operator !== "+") break;
      { const l = versions(n.left), r = versions(n.right); if ([...l, ...r].some(letters)) return cross(l, r); }
      break;
    case "ParenthesizedExpression": case "TSAsExpression": case "TSNonNullExpression": return versions(n.expression);
  }
  return [DYN];
}
const numbered = (s) => { let i = 0; return s.replaceAll(DYN, () => `{${i++}}`); };

function extract(file) {
  const code = readFileSync(file, "utf8");
  const ast = parse(code, { sourceType: "module", plugins: ["typescript", "jsx"] });
  const out = new Set();
  const add = (s, sure) => { const k = clean(s); if (isText(k) || (sure && /[A-Za-z]{2}/.test(k.replace(/\{\d+\}/g, "")))) out.add(k); };

  const hasJsx = (n) => {
    if (!n || typeof n !== "object") return false;
    if (n.type === "JSXElement" || n.type === "JSXFragment") return true;
    if (Array.isArray(n)) return n.some(hasJsx);
    return Object.entries(n).some(([k, v]) => k !== "loc" && v && typeof v === "object" && hasJsx(v));
  };
  /* The same rule React's compiler uses for text between tags. */
  const jsxText = (raw) => raw.split(/\r\n|\n|\r/).map((l, i, all) => {
    let t = l.replace(/\t/g, " ");
    if (i > 0) t = t.replace(/^ +/, "");
    if (i < all.length - 1) t = t.replace(/ +$/, "");
    return t;
  }).filter(Boolean).join(" ");
  const plain = (n) => n.quasis.map((q, i) => (q.value.cooked ?? "") + (i < n.expressions.length ? DYN : "")).join("");
  /* All versions, or (too many to list) the sentence with a value for each choice. */
  const whole = (n) => { const v = versions(n); return v.length > MOST ? [plain(n)] : v; };
  const addAll = (list, sure) => list.forEach((s) => { if (letters(s.replaceAll(DYN, ""))) add(numbered(s), sure); });
  /* The words inside a sentence are part of it; only what isn't is visited. */
  const inside = (n) => {
    if (!n || typeof n !== "object") return;
    if (["StringLiteral", "NumericLiteral"].includes(n.type)) return;
    if (n.type === "TemplateLiteral") return n.expressions.forEach(inside);
    if (n.type === "ConditionalExpression") { visit(n.test, n, "test"); inside(n.consequent); inside(n.alternate); return; }
    if (n.type === "LogicalExpression") { n.operator === "&&" ? visit(n.left, n, "left") : inside(n.left); inside(n.right); return; }
    if (n.type === "BinaryExpression" && n.operator === "+") { inside(n.left); inside(n.right); return; }
    visit(n, null, "x");
  };

  function runs(children) {
    let run = [""], any = false, sure = false;
    const more = (list) => { const next = run.flatMap((a) => list.map((b) => a + b)); run = next.length > MOST ? run.map((a) => a + DYN) : next; };
    const flush = () => { if (any) addAll(run, sure); run = [""]; any = false; sure = false; };
    for (const c of children) {
      if (c.type === "JSXText") { const t = jsxText(c.value); if (t) { more([t]); any = true; sure = true; } }
      else if (c.type === "JSXExpressionContainer") {
        const e = c.expression;
        if (e.type === "JSXEmptyExpression") continue;
        if (hasJsx(e)) { flush(); continue; }
        const v = versions(e);
        more(v);
        if (e.type === "StringLiteral" || e.type === "TemplateLiteral") any = true;
      } else flush();
    }
    flush();
  }

  const noTranslate = (el) => el.openingElement?.attributes.some((a) => a.type === "JSXAttribute" && ((a.name.name === "translate" && a.value?.value === "no")));
  function visit(n, parent, key) {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { for (const x of n) visit(x, parent, key); return; }
    switch (n.type) {
      case "ImportDeclaration": case "ExportAllDeclaration": case "TSTypeAnnotation": case "TSInterfaceDeclaration": case "TSTypeAliasDeclaration":
      case "TSTypeParameterInstantiation": case "TSLiteralType": case "TSUnionType": return;
      case "JSXElement": if (noTranslate(n)) return; runs(n.children); break;
      case "JSXFragment": runs(n.children); break;
      case "JSXText": return;
      case "JSXAttribute": {
        const name = String(n.name.name?.name ?? n.name.name);
        if (name === "name" || CODE_KEYS.has(name) || name.startsWith("data-")) return;
        break;
      }
      case "ObjectProperty": {
        const name = String(n.key.name ?? n.key.value ?? "");
        if (n.computed) visit(n.key, n, "key");
        if (CODE_KEYS.has(name)) { if (!["StringLiteral", "TemplateLiteral", "ConditionalExpression"].includes(n.value.type)) visit(n.value, n, "value"); return; }
        visit(n.value, n, "value"); return;
      }
      case "BinaryExpression":
        if (n.operator === "+") {
          // "a" + x + "b" reads as one run.
          const flat = []; (function f(b) { if (b.type === "BinaryExpression" && b.operator === "+") { f(b.left); f(b.right); } else flat.push(b); })(n);
          if (flat.some((x) => x.type === "StringLiteral" || x.type === "TemplateLiteral")) {
            const v = versions(n);
            addAll(v.length > MOST ? [flat.map((x) => x.type === "StringLiteral" ? x.value : x.type === "TemplateLiteral" ? plain(x) : DYN).join("")] : v);
            if (v.length > MOST) flat.forEach((x) => { if (x.type !== "StringLiteral") visit(x.type === "TemplateLiteral" ? x.expressions : x, n, "expr"); });
            else inside(n);
            return;
          }
        }
        if (["===", "!==", "==", "!=", "in"].includes(n.operator)) { for (const s of [n.left, n.right]) if (s.type !== "StringLiteral") visit(s, n, "cmp"); return; }
        break;
      case "SwitchCase": visit(n.consequent, n, "consequent"); return;
      case "TSAsExpression": case "TSSatisfiesExpression": visit(n.expression, n, "expression"); return;
      case "MemberExpression": case "OptionalMemberExpression": visit(n.object, n, "object"); if (n.computed && n.property.type !== "StringLiteral") visit(n.property, n, "property"); return;
      case "NewExpression": case "CallExpression": case "OptionalCallExpression": {
        const c = n.callee, name = c.name ?? c.property?.name ?? "";
        visit(c, n, "callee");
        const own = c.object?.name;
        const code = CODE_CALLS.test(name) || own === "console" || own === "localStorage" || own === "sessionStorage";
        for (const a of n.arguments) { if (code && (a.type === "StringLiteral" || a.type === "TemplateLiteral")) { if (a.type === "TemplateLiteral") visit(a.expressions, n, "x"); continue; } visit(a, n, "arg"); }
        return;
      }
      case "VariableDeclarator": if (/CONSENT_TEXT|_CSS$|^CSS$/.test(n.id.name ?? "")) return; break;
      case "TaggedTemplateExpression": return;
      case "StringLiteral": add(n.value); return;
      case "TemplateLiteral": {
        const v = whole(n);
        addAll(v);
        if (versions(n).length > MOST) visit(n.expressions, n, "x"); else inside(n);
        return;
      }
      case "Directive": return;
    }
    for (const [k, v] of Object.entries(n)) {
      if (["loc", "start", "end", "leadingComments", "trailingComments", "innerComments", "typeAnnotation", "typeParameters", "returnType", "extra"].includes(k)) continue;
      if (v && typeof v === "object") visit(v, n, k);
    }
  }
  visit(ast.program, null, "");
  return [...out];
}

export function catalog() {
  const seen = new Set(), byFile = {};
  for (const f of files) {
    const fresh = extract(f).filter((s) => !seen.has(s));
    fresh.forEach((s) => seen.add(s));
    if (fresh.length) byFile[relative(join(SRC, "app"), f).replace(/\\/g, "/")] = fresh;
  }
  /* Messages the server sends for the app to show. */
  const srv = join(ROOT, "supabase", "functions", "server"), said = new Set();
  for (const d of ["routes", "lib", join("lib", "billing"), "middleware"]) {
    for (const e of readdirSync(join(srv, d))) {
      if (!e.endsWith(".ts") || /\.test\.ts$|^email|^adminEmail/.test(e)) continue;
      serverMessages(readFileSync(join(srv, d, e), "utf8")).forEach((m) => { if (!seen.has(m)) said.add(m); });
    }
  }
  byFile.server = [...said];
  return byFile;
}

function serverMessages(code) {
  const out = [];
  const say = (v) => {
    if (!v) return;
    if (v.type === "StringLiteral" || v.type === "TemplateLiteral") versions(v).forEach((s) => out.push(clean(numbered(s))));
    else if (v.type === "ConditionalExpression") { say(v.consequent); say(v.alternate); }
    else if (v.type === "LogicalExpression") say(v.right);
  };
  (function visit(n) {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(visit);
    if (n.type === "ObjectProperty" && ["error", "title", "message"].includes(n.key.name)) say(n.value);
    if (n.type === "NewExpression" && /Error$/.test(n.callee.name ?? "")) n.arguments.forEach(say);
    for (const [k, v] of Object.entries(n)) if (!["loc", "leadingComments", "trailingComments", "innerComments"].includes(k) && v && typeof v === "object") visit(v);
  })(parse(code, { sourceType: "module", plugins: ["typescript"] }).program);
  return out.filter((m) => /^[A-Z{][\s\S]*[a-z]{2}/.test(m) && /\s/.test(m) && !/lookup failed|update failed|: \{\d\}$|is not set|STRIPE_|HTTP/.test(m));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const all = catalog();
  if (process.argv.includes("--list")) { console.log(JSON.stringify(all, null, 1)); }
  else {
    const dir = join(SRC, "app", "i18n", "lang");
    const keep = new Set(JSON.parse(readFileSync(join(ROOT, "scripts", "i18n-keep.json"), "utf8")));
    const places = new Set(files.flatMap((p) => [...readFileSync(p, "utf8").matchAll(/data-i18n=(?:"([\w-]+)"|\{[^}]*?"([\w-]+)" : undefined\})/g)].map((m) => m[1] ?? m[2])));
    for (const f of readdirSync(dir)) {
      const dict = JSON.parse(readFileSync(join(dir, f), "utf8"));
      let missing = 0, total = 0;
      for (const [file, list] of Object.entries(all)) {
        const m = list.filter((s) => !(s in dict) && !keep.has(s)); total += list.length; missing += m.length;
        if (m.length) console.log(`\n${f} · ${file}\n` + m.map((s) => "  " + s).join("\n"));
      }
      // "Approved@@claim" needs a data-i18n="claim" on some page and a plain "Approved" to fall back on.
      for (const k of Object.keys(dict)) {
        const [en, place] = k.split("@@");
        if (place !== undefined && (!places.has(place) || !(en in dict))) { missing++; console.log(`\n${f}: "${k}" is never used`); }
      }
      console.log(`\n${f}: ${total - missing} of ${total} strings translated, ${missing} missing`);
      if (missing) process.exitCode = 1;
    }
  }
}
