/* The language tests, for the build (npm run test:i18n): the website's
   translations (src/app/i18n/match.test.ts) and the emails'
   (supabase/functions/server/lib/emailTranslations.test.ts). They are bundled to
   plain JavaScript first, so any Node the host uses can run them; the email
   test is written for Deno, so Node gets the few Deno calls it makes. */
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TESTS = ["src/app/i18n/match.test.ts", "supabase/functions/server/lib/emailTranslations.test.ts"];
const DENO = `import { test as __test } from "node:test"; import { readFileSync as __read } from "node:fs";
globalThis.Deno ??= { test: __test, readTextFileSync: (p) => __read(p, "utf8"), env: { get: (k) => process.env[k] } };`;

const out = mkdtempSync(join(tmpdir(), "i18n-test-"));
let status = 1;
try {
  const files = await Promise.all(TESTS.map(async (t, i) => {
    const outfile = join(out, `${i}.mjs`);
    await build({
      entryPoints: [join(ROOT, t)], outfile, bundle: true, platform: "node", format: "esm", logLevel: "warning",
      external: ["npm:*", "jsr:*"], banner: { js: DENO },
      // The tests read files next to themselves, not next to the bundle.
      define: { "import.meta.url": JSON.stringify(pathToFileURL(join(ROOT, t)).href) },
    });
    return outfile;
  }));
  status = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" }).status ?? 1;
} finally { rmSync(out, { recursive: true, force: true }); }
process.exit(status);
