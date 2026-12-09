# Didit identity verification — integration playbook

> **For the Claude Code agent reading this in the Final Pass Down (FPD) repo.**
> This file records how Didit ID + face verification is connected to **Vital Clone (VC)**: live, tested, and updated through **2026-12-09** (VC `main` at `ba2efa6`, migrations v145–v149). Rebuild the parts FPD needs, in the order below.
>
> - Don't skip the **"Ask the user"** checkpoints.
> - Don't skip the lessons in §13. Each one is a mistake that already happened once.
> - VC grew a lot after the first version (invitations with no account, a hidden re-check schedule, one-check-per-action, admin delete/clear, refused documents, KYB). **Copy only what FPD's flows need** (§3). §11 has the one FPD flow already planned.
>
> **The human:** copy this file into the FPD repo (for example as `DIDIT-PLAYBOOK.md`). Then tell Claude: *"Follow DIDIT-PLAYBOOK.md to connect Didit to Final Pass Down."*

---

## 0. Ground rules for the agent

- **Real money.** Didit bills each completed check from a prepaid balance: about **$0.30** for an ID check and about **$0.10** for a face re-check. Never complete a check yourself. Real checks are run by the human with their own ID and face.
- **Production approvals.** Every migration apply, function deploy, secret change, merge to `main`, and enforcement switch needs an explicit "yes" from the user in chat, for that batch. Dry-run SQL inside `begin … rollback` first.
- **Secrets:**
  - Never print a secret, never paste one into chat, and never take a screenshot of a screen that shows one.
  - To move a secret, use the Copy button, then `Get-Clipboard` straight into a temporary file. Set the Supabase secret from that file, delete the file, and clear the clipboard.
  - To verify a secret, compare hashes (`supabase secrets list` shows the sha256 of each value).
- **The user's private details** (name, email, document data) never go into commits, PR text or logs.

## 1. What was built in Vital Clone (the reference)

| Piece | VC implementation |
|---|---|
| Provider | Didit (business.didit.me), hosted verification page, API v3 |
| Checks | **Full ID check (KYC):** ID document + passive liveness + face match. **Face re-check (Biometric Authentication):** liveness + face match against the face from the person's own approved KYC. Whichever check a person does first scans the ID; every later one is a face match only. |
| Purposes (`identity_verifications.purpose`) | `legacy_contact` (invitee accepting a legacy-contact invite) · `successor` (named successor accepting a vault) · `takeover` (successor waking a memorialized vault; face check within 24h) · `live` (before Vital Clone Live calls) · `live_photo` (every change of the Live photo) · `voice` (every voice re-record) |
| Invitations with no account (v146) | Legacy contacts and successors verify **straight from the invitation email**, without signing up. The emailed 64-hex token is the credential (only its SHA-256 is stored). Links last **7 days**, a day-5 reminder goes out, and one link may start **3** Didit sessions. A successor's checks move onto their account when they sign in with the invited address. |
| Hidden re-check (v146) | After each passing check, the next Live face check falls due at a **random time 14–45 days later**. The due date sits in a server-only table and is **never** sent to the browser. |
| One check = one action (v148/v149) | A `live_photo` or `voice` check pays for **one** change within 30 / 60 minutes of approval. The server claims it (`consumed_at`) and gives it back if the change fails. The **first** voice or first Live face accepts any approved self check from the last 24h, so one check in the clone wizard covers both. |
| Refused documents (12-07) | Documents without the holder's photo (health insurance, tax, Social Security, firearm cards) are removed from the Didit workflow **and** declined server-side as `document_not_accepted`. |
| One document, one person | The same document number (peppered hash) approved under a different email goes to an admin (`document_used_by_another`). |
| Admin | Review queue with approve/decline override (requires a note, **emails the person**, and **mirrors the decision on the Didit session**). Delete (erases at Didit too, with warnings before losing the only approved ID) and Clear (the person must verify again). Shown in Admin › Identity checks, **Legacy Verify** and **Custody**. |
| Switches | `DIDIT_ENFORCE=true` turns on the Live / successor-handover / takeover gates. **Always on regardless:** invitation checks, Live photo change, voice re-record, first clone creation. The client asked for those outright. |
| Partner KYB (v147) | Didit business verification before an admin approves a partner. Off until `DIDIT_KYB_WORKFLOW_ID` is set. Not relevant to FPD unless asked. |
| Monitoring | System Health probes Didit for free (a decision lookup for a session that can't exist: 404 = key OK, 401/403 = key wrong) and lists missing secrets by name. |
| Tests passed on live | ID check (Approved, face 76.9); face re-check (selfie only, face 99.15); the client's own real ID check (Approved, face 96.9); webhook 100% delivered; costs exactly $0.30 / $0.10 |

Reference source (repo `shubham01g/Vital-Clone`, branch `main`; read it with `gh`):

| What | Path |
|---|---|
| Migrations | `supabase-v145-identity-verification.sql` (base), `supabase-v146-identity-invites.sql` (invites, face schedule, `cleared`, status guard), `supabase-v146b-identity-invite-reminders-cron.sql`, `supabase-v147-partner-kyb.sql`, `supabase-v148-live-photo-didit.sql` (`consumed_at`, column guard), `supabase-v149-voice-didit.sql` |
| Edge function | `supabase/functions/identity-verify/index.ts` (the header comment lists every route) |
| Pure helpers + tests | `supabase/functions/identity-verify/lib.ts`, `lib.test.ts` |
| Gates | `supabase/functions/_shared/identity.ts` |
| Invitation tokens + emails | `supabase/functions/_shared/identity-invites.ts` |
| Gate callers | `supabase/functions/clone-api/index.ts` (Live start, Live photo, voice), `supabase/functions/vault-succession/index.ts` (accept, hand-over, wake) |
| Frontend | `src/utils/identityApi.ts`, `src/app/components/IdentityVerifyDialog.tsx`, `src/app/pages/VerifyReturn.tsx`, `src/app/pages/settings-tabs/IdentityStatusCard.tsx`, `src/app/pages/LegacyContactInvitation.tsx`, `src/app/pages/VaultAccept.tsx` |
| Admin UI | `src/app/pages/admin/AdminIdentity.tsx`, `src/app/components/admin/IdentityCheckRow.tsx`, `src/app/pages/admin/AdminLegacyVerification.tsx` (Legacy Verify), `src/app/pages/admin/AdminSuccession.tsx` (Custody) |
| Health probe | `supabase/functions/system-health/index.ts` (`probeDidit`) |

`gh api repos/shubham01g/Vital-Clone/contents/<path> --jq .content | base64 -d` prints any of these files.

## 2. FPD facts

**Known:**
- Supabase project `evedkmczpuficbzsvhts`, repo `shubham01g/FPD`.
- The backend is one Hono-style `server` edge function (`supabase/functions/server/routes/…`). Deploy with:
  `supabase functions deploy server --project-ref evedkmczpuficbzsvhts --workdir <worktree>`
- FPD has **no** `schema_migrations` tracking, so apply SQL by hand (`supabase db query --linked -f file.sql`, from the linked main checkout). Also add a copy under `database/migrations/` so the paste-in record stays complete.
- `npx deno` rewrites `package.json` unless you use `DENO_NO_PACKAGE_JSON=1 … --no-config`. Revert `package.json` after any deno run.
- Never redeploy `server-billing` from main. Prod doesn't use it.
- FPD opens Vital Clone in a **new tab** through a signed SSO link. FPD users are **separate Supabase users** from VC users, so an identity verified in VC doesn't carry over to FPD, and the reverse.
- **FPD gets its own Didit organization**, not an application inside VC's. The client is creating it. Didit allows one email per organization membership and the developer's email is already in VC's org, so the client must invite a **second email** for the developer. Nothing is shared with VC: own balance, workflows, API key, webhook.
- **The first planned FPD use is Emergency Recovery** (the client's "disaster protection"). See §11.
  - Admin side: `PUT /admin/disaster-recovery/:userId` in `supabase/functions/server/routes/entitlements.ts` opens a 48h bulk-export bypass.
  - UI: `src/app/components/DisasterRecovery.tsx` (member) and `src/app/components/admin/DisasterRecoveryAdmin.tsx` (admin).

**Confirm in the repo before designing:** the frontend framework and router, how auth tokens reach the server function, whether `server` has `verify_jwt` on, the admin model (and whether admin sessions have 2FA), and the current shape of the Emergency Recovery routes (line numbers above are from 2026-12-06).

## 3. Ask the user before writing any code

1. **Which FPD flows need a check, and which check?** Emergency Recovery is planned (§11). Ask whether anything else is wanted (for example FPD's own legacy contacts or executors). Don't copy VC's purposes by default.
2. **One check or a recurring re-check?** If recurring, ask whether it should be a fixed interval or VC's hidden random window (14–45 days).
3. **Always on, or behind `DIDIT_ENFORCE`?** VC splits it: some checks the client asked for are always on, the rest wait for the switch. Get this per flow.
4. **Name matching:** must the name on the ID match a name someone typed? If yes, which field holds the expected name? (For Emergency Recovery the person is the account owner, so there is nothing to match against, but §6.4's "same person as the ID on file" rule still applies.)
5. **Didit organization status:** has the client created the FPD org and invited the second email? Is the FPD org on **Sandbox or Live**? VC had to use Live because Sandbox couldn't be selected; Live bills every test check.
6. **Accepted documents:** VC accepts only photo documents (passport, driving licence, national ID card). Confirm the same for FPD, then restrict the workflow (§8) **and** keep the server-side refusal (§6.4).
7. **Privacy Policy:** FPD's policy needs a Didit / biometric clause approved by the client's lawyer. Ask who supplies it. Checks that are enforced must not go live before that wording is published.

## 4. Architecture

```
Browser (FPD)                    FPD edge function  "identity-verify"                    Didit
──────────────                   ─────────────────────────────────────                    ─────
consent dialog ──POST /session──▶ auth user → satisfied? reuse? → insert row ──POST /v3/session/──▶ (hosted page URL)
   ◀────────── { url, verificationId } ◀───────────────────────────────────────────────────┘
window.location = url ───────────────────────────────────────────────────────────────────▶ user does ID + selfie
                                                                                          │
/verify/return?v=<id>  ◀──────────── callback (<site>/verify/return?v=<id>) ◀─────────────┤
   polls POST /status ──────────▶ reads row; if pending >15s, GET /v3/session/{id}/decision/ (backstop)
                                                                                          │
                                  POST /webhook ◀──────── signed status.updated (v3) ──────┘
                                  verify HMAC + timestamp → dedupe event_id → GET decision → applyDecision()
                                  → update row, stamp user settings, schedule next face check, side effects

Other FPD routes ── gate(userId) ──▶ reads settings / identity_verifications; enforced per §3.3
```

- **`vendor_data`** is the key Didit uses to find a person's reference face for a face re-check. In VC it's the Supabase **user id**; for invitees with no account, `lc:<legacy contact id>` / `succ:<successor id>`; for KYB, `kyb:<application id>`. Store it on every row (`vendor_data` column) and reuse the one from the approved KYC when starting a face check.
- The **webhook decides**. The return page's `?status=` from Didit is only a hint. The page polls our own `/status`.
- Put this in its **own edge function** with `verify_jwt = false`, because Didit's webhook carries no JWT. Browser routes check the bearer token inside the function. Don't loosen JWT checks on the existing `server` function. Other FPD code (the `server` function) calls the gate helpers, which only read tables.

## 5. Database (adapt names to FPD's schema)

The base, from VC v145 + v146 + v148. Leave out the invitee columns and `consumed_at` if FPD doesn't need those features.

```sql
BEGIN;
CREATE TABLE IF NOT EXISTS public.identity_verifications (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid REFERENCES auth.users(id) ON DELETE CASCADE,   -- NOT NULL unless invitees without accounts are needed
  purpose          text NOT NULL CHECK (purpose IN (/* FPD purposes, from §3 */ 'emergency_recovery')),
  workflow         text NOT NULL CHECK (workflow IN ('kyc','biometric','reuse')),
  vendor_data      text,                                  -- exactly what Didit was given
  didit_session_id text UNIQUE,
  session_url      text,
  status           text NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','approved','declined','in_review','abandoned','expired','cleared')),
  didit_status     text,
  doc_type text, doc_country text, full_name text, date_of_birth date,
  doc_number_hash  text,              -- sha256(PEPPER + ':' + normalised number), never the number
  liveness_score numeric, face_match_score numeric,
  warnings         jsonb NOT NULL DEFAULT '[]'::jsonb,
  review_reason    text,
  consent_text     text, consented_at timestamptz,   -- the exact wording the user agreed to
  consumed_at      timestamptz,       -- only for "one check pays for one action" purposes (§6.6)
  override_by uuid, override_note text, override_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS identity_verifications_user_idx ON public.identity_verifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS identity_verifications_doc_idx  ON public.identity_verifications (doc_number_hash) WHERE doc_number_hash IS NOT NULL;
CREATE TABLE IF NOT EXISTS public.didit_events (event_id text PRIMARY KEY, session_id text, received_at timestamptz NOT NULL DEFAULT now());

-- Only if there's a recurring face re-check. Server-only: the due date must never be readable by members.
CREATE TABLE IF NOT EXISTS public.identity_face_schedule (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  due_at timestamptz NOT NULL, set_at timestamptz NOT NULL DEFAULT now(), verification_id uuid
);

-- Server-only tables: RLS on, no policies, no browser grants.
ALTER TABLE public.identity_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.didit_events          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.identity_face_schedule ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.identity_verifications, public.didit_events, public.identity_face_schedule FROM anon, authenticated;
GRANT ALL ON public.identity_verifications, public.didit_events, public.identity_face_schedule TO service_role;

-- Gate timestamps on whatever per-user settings table FPD has.
ALTER TABLE public.<user_settings_table>
  ADD COLUMN IF NOT EXISTS identity_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS face_verified_at     timestamptz;
COMMIT;
```

**Guard every column a check unlocks.** If members can update a row through RLS, they can set the "verified" status themselves and skip Didit. VC found this three times and fixed each with a `BEFORE INSERT OR UPDATE` trigger that, for the `anon`/`authenticated` roles, resets the protected columns to their old values (service role, cron and the SQL editor pass through). See `protect_legacy_contact_status` (v146) and `protect_live_face_columns` (v148/v149). In FPD, check this for the gate timestamps and for whatever row Emergency Recovery's state lives in.

## 6. Server (`supabase/functions/identity-verify/`)

**Secrets it reads:**
- `DIDIT_API_KEY`
- `DIDIT_WEBHOOK_SECRET`
- `DIDIT_KYC_WORKFLOW_ID`
- `DIDIT_BIOMETRIC_WORKFLOW_ID` (if face re-checks are used)
- `IDENTITY_HASH_PEPPER` (a random 32+ byte hex string)
- `APP_URL` (where Didit sends users back; VC also accepts the request's own allowed origin, for white-label sites)
- `DIDIT_ENFORCE` (left unset until §9 step 9)

`supabase/config.toml`:
```toml
[functions.identity-verify]
verify_jwt = false   # /webhook is HMAC-signed by Didit; browser routes check the bearer token in code
```

### 6.1 Pure helpers (`lib.ts`, unit-test these)

```ts
export const TIMESTAMP_SKEW_SECONDS = 300;
export async function hmacHex(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sameHex(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

/** Didit v3: X-Signature = hex HMAC-SHA256 of the RAW body; X-Timestamp = unix seconds (±300s). */
export async function verifyDiditSignature(secret: string, rawBody: string, signature: string | null, timestamp: string | null, now = Date.now() / 1000) {
  const sig = (signature ?? "").trim().toLowerCase();
  const ts = Number(timestamp ?? "");
  if (!secret || !sig || !Number.isFinite(ts) || Math.abs(now - ts) > TIMESTAMP_SKEW_SECONDS) return false;
  return sameHex(await hmacHex(secret, rawBody), sig);
}

export function mapStatus(s?: string | null) {
  switch (s) { case "Approved": return "approved"; case "Declined": return "declined"; case "In Review": return "in_review";
    case "Abandoned": return "abandoned"; case "Expired": case "Kyc Expired": return "expired"; default: return "pending"; }
}

/** Documents without the holder's photo are never accepted. Unknown types pass. */
export function isRefusedDocument(docType?: string | null) {
  const t = String(docType ?? "").toLowerCase();
  return !!t && /health\s*insurance|\btax\b|social\s*security|firearm|weapons?\s*licen/.test(t);
}

/** Hidden re-check: a secure-random time 14–45 days after `fromMs` (only if FPD wants it). */
export function pickFaceDueAt(fromMs: number, rand01: number) {
  const DAY = 86_400_000, r = Math.min(Math.max(Number.isFinite(rand01) ? rand01 : 0, 0), 1 - 1e-9);
  return new Date(fromMs + 14 * DAY + Math.floor(r * 31 * DAY)).toISOString();
}
export const secureRandom01 = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
```

`summarizeDecision(decision)` keeps only the following. It never keeps image URLs, and a unit test asserts that.
- From `id_verifications[0]`: `document_type`, `issuing_state`, `full_name`, `date_of_birth` and `document_number` (normalised; hash it, never store it).
- `liveness_checks[0].score` and `face_matches[0].score`.
- The `warnings` from all of them.
- `faceResultsApproved`: true only if every liveness and face-match result is "Approved".

Copy VC's `lib.ts`. It also has a lenient `namesMatch` (any shared word of 2+ letters, accents stripped) for "Sam Lee" vs "Samuel J. Lee", and `deleteWarnings` for the admin delete (§6.8).

### 6.2 Starting a session (`POST /session`, signed-in users only)

1. Authenticate from `Authorization: Bearer <jwt>` (`admin.auth.getUser(jwt)`).
2. Check the user may verify for this purpose. If the purpose is **already satisfied**, return `{satisfied:true}` without creating anything.
3. Require `consentText` from the client. Store it with `consented_at`.
4. **Reuse:** if the user already has an approved KYC and the purpose only needs "is this the named person", insert a `workflow:'reuse'` row from the stored result. That costs nothing and creates no Didit session.
5. Rate-limit (VC allows 5 per hour and 12 per day per user).
6. **Choose the workflow:** if a KYC is on file and the purpose only needs "same face as before", use **biometric**, with the `vendor_data` of that KYC row. Otherwise KYC with `vendor_data = user.id`.
7. Insert the row, then create the session:

```ts
const res = await fetch("https://verification.didit.me/v3/session/", {
  method: "POST",
  headers: { "x-api-key": DIDIT_API_KEY, "Content-Type": "application/json" },
  body: JSON.stringify({
    workflow_id: workflow === "biometric" ? BIOMETRIC_WORKFLOW_ID : KYC_WORKFLOW_ID,
    vendor_data: vendorData,                                // ← reference face lookup key
    callback: `${site}/verify/return?v=${row.id}`,          // Didit appends ?verificationSessionId=&status=
    metadata: { purpose, verificationId: row.id },
  }),
});
// Face re-check with no stored face (e.g. the KYC session aged out of retention) → Didit answers 400.
// Fall back to a full KYC session (vendor_data = user.id); applyDecision then compares it with the ID on file.
```

Then:
- If session creation fails, delete the row and return a friendly 502.
- Save `session_id` and `url` on the row, and return `{ url, verificationId, workflow }`.
- Didit may hand back the person's **existing unfinished session** for the same workflow and `vendor_data`. If that `session_id` is already on another row, move this request onto that row instead of creating a duplicate.

### 6.3 Webhook (`POST /webhook`, no auth header)

```ts
if (!DIDIT_WEBHOOK_SECRET) return json({ error: "Webhook not configured" }, 503);
const raw = await req.text();                                   // RAW bytes, before any JSON parsing
if (!await verifyDiditSignature(DIDIT_WEBHOOK_SECRET, raw, req.headers.get("X-Signature"), req.headers.get("X-Timestamp")))
  return json({ error: "Invalid signature" }, 401);
const evt = JSON.parse(raw);
const sessionId = String(evt.session_id ?? ""); if (!sessionId) return json({ ok: true, ignored: "no session" });
const eventId = String(evt.event_id ?? `${sessionId}:${evt.status}:${evt.timestamp}`);
// insert into didit_events; unique violation (23505) → return { ok:true, duplicate:true }
// row = identity_verifications where didit_session_id = sessionId; none → 200 { ignored: "unknown session" }  (Didit's test events land here)
// pending status → just update didit_status
// final → decision = await GET /v3/session/{id}/decision/ (fallback: evt.decision) → applyDecision(row, decision)
// on processing error: delete the didit_events row and return 500 so Didit retries
```

### 6.4 `applyDecision(row, decision)`

Order matters; each rule only runs while the status is still "approved":
- If an admin overrode the row, or it's already approved or declined, leave it alone. In-review rows can still move.
- **Refused document:** a KYC whose `doc_type` matches `isRefusedDocument` → `declined` (`document_not_accepted`), whatever Didit decided.
- **Biometric:** "Approved" but `faceResultsApproved` is false → `in_review` (`face_results_incomplete`).
- **New KYC when one is already on file:** the date of birth and name must match the earlier one, or it goes to `in_review` (`differs_from_id_on_file`). This stops someone verifying with a borrowed ID later.
- **Named-person purposes:** if the ID name doesn't match the expected name → `in_review` (`name_mismatch`).
- **One document, one person:** if the same `doc_number_hash` is approved or in review for a different email → `in_review` (`document_used_by_another`).
- Write the summary fields and `doc_number_hash`, and set `decided_at` once final.
- **Approved:**
  - stamp `identity_verified_at` (KYC only) and `face_verified_at` (KYC or biometric)
  - if there's a recurring re-check, upsert `identity_face_schedule.due_at = pickFaceDueAt(now, secureRandom01())`
  - run the purpose's side effect (in FPD: start the Emergency Recovery window, §11).

### 6.5 `POST /status`

Returns:
- `{ enforced, satisfied, identityVerifiedAt, idOnFile, latest:{id,purpose,workflow,status,reviewReason,decidedAt} }`
- `idOnFile` lets the dialog say "face match only, about 30 seconds" instead of "ID + selfie, about 2 minutes".
- **Never return the next re-check date** if the schedule is meant to be unpredictable. Admins see it; members don't.
- **Missed-webhook backstop:** if the latest row is still pending more than 15s after creation, fetch the decision from Didit and apply it.

### 6.6 Gates (`_shared/identity.ts`) and account deletion

```ts
export const identityEnforced = () => (Deno.env.get("DIDIT_ENFORCE") ?? "").trim().toLowerCase() === "true";
export async function someGate(admin, userId, opts: { always?: boolean } = {}) {
  if (!opts.always && !identityEnforced()) return { ok: true };     // always-on checks ignore the switch
  // read identity_verified_at / face schedule / an approved row for this purpose …
  return { ok: false, code: "identity_required", message: "Please verify your identity first — a quick ID and face check." };
}
```

- Protected routes return **403** with `{ code }`. The frontend recognises the codes and opens the verify dialog. VC's codes: `identity_required`, `face_check_due`, `takeover_check_required`, `live_photo_check_required`, `voice_check_required`.
- **One check pays for one action** (VC `claimLivePhotoCheck` / `claimVoiceCheck`): find the newest approved, unconsumed check of that purpose decided within N minutes, then `update … set consumed_at = now() where id = $1 and consumed_at is null` and only proceed if a row came back (so two parallel requests can't share one). If the action then fails, set `consumed_at` back to null. Use this pattern if an FPD action must be re-verified every single time.
- **Account deletion** (before deleting the auth user): for every `didit_session_id` of the user, send
  `DELETE https://verification.didit.me/v3/session/{id}/delete/` with body `{"deletion_instruction":"privacy_erasure"}`.
  This is best effort and must never block the deletion. 2xx or 404 both mean gone.

### 6.7 Admin review

- `/admin/list` returns checks (filter by status), with the person's name/email and, for admins only, the next face-check date.
- `/admin/override { id, decision, note }` approves or declines; the note is required (5+ chars), recorded in `override_*`, and written to an audit log **under the admin's id** (not the member's, if members can read their own activity log). Then:
  - **Approve** stamps the gate timestamps and runs the side effect, as if Didit had approved.
  - **Decline** of the only approved KYC clears the person's verified state.
  - **Mirror it on Didit**, so the Didit console doesn't keep showing "In Review": `PATCH https://verification.didit.me/v3/session/{id}/update-status/` with `{"new_status":"Approved"|"Declined","comment":"…"}` (needs Sessions write). Best effort. The `status.updated` webhook this fires is ignored because `override_at` is set.
  - **Email the person** the outcome. Every "in review" screen promises an email, and the client couldn't find where to approve until VC added this.
- Admin routes require admin permission, plus 2FA if FPD has it.

### 6.8 Admin delete and clear (VC v146)

- **Delete** `{ id, note, confirm? }`: erase the session at Didit **first** (if that fails, keep our row so the session id isn't lost), then delete the row and its `didit_events`, then undo what it unlocked. Before deleting, return **409 `confirm_required`** with warnings when it's the person's only approved ID (deleting it erases the reference face: they must do a full ID check again and face re-checks have nothing to compare with), or a session that may still be in progress.
- **Clear** `{ userId, note }`: nothing is erased; approved checks become `cleared`, the gate timestamps and face schedule are removed, and the person must verify again. An override-approve undoes it.

## 7. Frontend

- **`identityApi.ts`:** `startIdentityCheck(purpose, links)` and `getIdentityStatus(...)`. Also `waitForDecision` (polls `/status` until it's satisfied or final), `isIdentityGateCode`, and `rememberReturn`/`takeReturn`, which save where the user was in localStorage: only same-site paths, valid for 6 hours.
- **Consent text:** one exact `IDENTITY_CONSENT_TEXT` constant, sent to the server and stored with each check. It must name only the documents the workflow accepts. VC's current wording (adapt the product name):
  > Vital Clone uses Didit, an identity verification provider, to check a government ID (passport, driving licence or national ID card) and a short live selfie, to confirm that I am a real person and that I match my ID. Didit processes my ID images and face data on Vital Clone's behalf. Vital Clone keeps only the result — my name, date of birth, document type and country, and a one-way fingerprint of the document number — never the images. Later face checks compare a new selfie with the face from my verified check. Didit keeps the check while my account needs it, and it is erased when I delete my account. I agree to this identity check and to the processing of my biometric data for it.
- **`IdentityVerifyDialog`:**
  1. consent checkbox; the time estimate depends on `idOnFile` (face match ≈ 30 s, ID + face ≈ 2 min)
  2. `startIdentityCheck`
  3. if `satisfied`, done
  4. otherwise `rememberReturn` and `window.location.href = url`
  5. inside an iframe, open a **new tab** within the click instead (frames may not get the camera), and poll from the dialog
- **`/verify/return?v=<id>`:** must be a real route, reachable signed out too (people finish on another device via Didit's QR code). It polls `/status` for up to 2 minutes, shows approved, in review, declined or still working, then goes back to the remembered path. A `document_not_accepted` decline must say which documents work.
- **Status card** (Settings): verified, in review or not verified, with a "Verify my identity" / "Do my face check now" button. This lets people verify voluntarily before enforcement, and it's how you test safely.
- **Admin page:** review queue with override (note required), delete and clear, and a sidebar count of checks waiting for review.
- **Copy:** an FAQ entry, plus any assistant or knowledge-base text that mentions the checks.

## 8. Didit console setup (FPD's own organization)

Do this through Claude in Chrome, or guide the human click by click. The labels below are from the 2026-12 console. Signing in to the FPD org uses the **second email** (§2).

1. **Organization / application:** confirm you're in the **FPD** organization, not VC's. Note the application ID. Check the Live/Sandbox toggle (§3.5).
2. **Workflows → KYC:**
   - Start from the "Basic KYC" / "KYC Workflow" template.
   - Keep **ID verification**, **Liveness** (method **Passive**) and **Face match**.
   - Turn **off** Device & IP analysis (+$0.03) and everything else.
   - In ID verification, **remove Health Insurance card, Tax card, Social Security card and Firearm License for all countries** (VC did this on 2026-12-08), so only photo documents are offered.
   - Rename it (for example "FPD – ID check") and click **Publish**. Its **workflow ID** (a UUID, in the URL) goes in `DIDIT_KYC_WORKFLOW_ID`. Every later edit needs **Publish** again.
3. **Workflows → Biometric Authentication** (if re-checks are used): Liveness (Passive) + Face match, Device & IP off. Rename, Publish, and note the ID for `DIDIT_BIOMETRIC_WORKFLOW_ID`.
4. **Developers → API keys → Create key:**
   - Name it, choose **Live**, Expires **Never**.
   - Access **Custom**, with Resources **Sessions: Write** (this ticks Read too; Write is also what the admin-override status mirror needs) and **Decisions: Read**. Nothing else, and no Media (the code never reads images).
   - Limits: all workflows, all session statuses, any IP. Generate.
   - **The secret is shown once.** Click its copy icon and save it with `Get-Clipboard` into a temporary file. Never take a screenshot of this screen.
5. **Developers → API keys → Redirects and domains:** leave **Redirect URLs** and **Allowed domains** both empty. An empty Allowed domains list means no callback restriction; a populated list breaks other return origins. Callbacks with an empty Redirect URLs list were confirmed working in VC.
6. **Developers → Webhooks → Add endpoint:**
   - URL `https://evedkmczpuficbzsvhts.supabase.co/functions/v1/identity-verify/webhook`
   - Version **v3**, Environment Live, event **`status.updated` only**.
7. **Webhook signing secret:**
   - Open the endpoint. Under **Signing secret** click **Reveal**. Didit then requires the human to have an **authenticator app or passkey** under Account security; only the human can set that up.
   - Copy the secret. It's a random string, **not the URL**.
8. **Application settings → Data and privacy:**
   - Retention to the plan maximum (Free = 1 year).
   - Leave "Face templates after a session is deleted" on **Delete with the session**.
   - A face re-check finds the stored face through `vendor_data` for as long as the original session exists. After that, the code falls back to a full ID check.

## 9. Rollout order

1. Feature branch in a dedicated worktree. Commit and push after each change, and never touch `main` without approval.
2. Migration: dry-run inside `begin … rollback` → **ask** → apply.
3. Deploy `identity-verify`, and any changed functions, with **`DIDIT_ENFORCE` unset** → **ask**. Before replacing a live function, diff its deployed source against the repo.
   - **Careful with always-on gates.** A gate that ignores `DIDIT_ENFORCE` blocks users the moment its function deploys. If the frontend that handles its 403 code isn't live yet, they can't get past it. In VC, `clone-api` had to be deployed **right after** the frontend merge, not before.
4. Console setup (§8).
5. Secrets → **ask**. Set the API key, webhook secret, workflow IDs and pepper; check them by hash, not by value.
6. Checks:
   - An unsigned `POST /webhook` returns **401** (it returns 503 while the secret is missing).
   - The console's **Send test event** returns **200**. It hits an unknown session, so nothing changes. Delete its row from `didit_events` afterwards.
7. Merge the frontend → **ask**. With enforcement off, users only see the voluntary card and the always-on flows.
8. Live tests by the human (§10).
9. Publish the Privacy Policy wording the client approved, then set `DIDIT_ENFORCE=true` → **ask**. Then test the gates.
10. **Rollback:** unset `DIDIT_ENFORCE`. Every enforced gate stops within seconds, with no redeploy. (Always-on gates need a code change or redeploy.)

## 10. Test plan and how to verify each check

The human does the checks, ideally on their own account. Each costs real money, so plan the list before starting.

| Test | Human does | Expected |
|---|---|---|
| 1. Full ID | Settings → Verify my identity → ID + selfie | Card shows "Identity verified"; Didit returns them to the site |
| 2. Face re-check | Agent makes the re-check due (`update identity_face_schedule set due_at = now() …` or back-dates `face_verified_at`; **ask first**); human clicks "Do my face check now" | Selfie only, **no ID asked**. If Didit asks for an ID, the stored face wasn't found and it fell back to KYC. |
| 3. Purpose flows | Each gated flow from §3 (for FPD: Emergency Recovery, §11) | Approved, or `in_review` with a clear `review_reason` |
| 4. Admin review | An admin approves or declines an in-review check | Row updated, person emailed, Didit console shows the same status |
| 5. Gates (after enforce) | Try each protected action unverified | 403 with code → dialog opens → after verification the action works |

**The agent checks after each test:**
- **Database:** the latest `identity_verifications` row has `status='approved'`, the right `workflow` and `vendor_data`, consent text, the scores, `decided_at`, and the stamps in the settings table. KYC rows have a name, date of birth and a 64-character `doc_number_hash`. There are **no image URLs anywhere**.
- **`didit_events`:** about 3 events per session (Not Started → In Progress → final).
- **Didit Webhooks page:** endpoint "Healthy", deliveries all 200.
- **Didit API key → recent requests:** `POST /v3/session/` returns 201 and `GET …/decision/` returns 200. The request's `api_key` prefix matches the current key, and the user agent is `SupabaseEdgeRuntime … ref=evedkmczpuficbzsvhts`.
- **Balance:** it drops by exactly $0.30 per ID check and $0.10 per re-check.
- **Cleanup:** don't delete the human's first KYC session, because re-checks depend on it. Delete sessions from throwaway test accounts in Didit afterwards.

## 11. FPD flow already planned: Emergency Recovery

Drafted on 2026-12-06 from the client's request to "plug Didit into disaster protection". **Confirm it with the user (§3) before building.**

Today a Master Admin opens a 48h bulk-export bypass for a member (`PUT /admin/disaster-recovery/:userId`). Proposed:
1. When the admin grants the bypass, the state becomes **`bypass_pending_identity`**, with no `bypass_expires_at` yet.
2. The member's `DisasterRecovery.tsx` shows "Verify your identity to open Emergency Recovery" and runs the Didit check (purpose `emergency_recovery`). First time: full ID. If an approved ID is on file: face match only.
3. On **Approved** (webhook, via `applyDecision`'s side effect), the **48h window starts from the approval time**, not from the admin's grant.
4. If the result is declined or in review, the admin sees it in `DisasterRecoveryAdmin.tsx` and can override with a required reason (§6.7). The override starts the window the same way.
5. Probably **always on** (not behind `DIDIT_ENFORCE`), like VC's invitation checks, since the client asked for it outright. Ask.
6. The member must not be able to set the bypass state themselves (guard trigger, §5).

## 12. Didit documentation

- Sessions API, create: https://docs.didit.me/sessions-api/create-session
- Sessions API, decision: https://docs.didit.me/sessions-api/retrieve-session
- Webhooks (headers, signatures, retries): https://docs.didit.me/integration/webhooks
- API keys, scopes, redirects and domains: https://docs.didit.me/console/api-keys
- Workflows (KYC, Biometric Authentication): https://docs.didit.me/console/workflows
- Auth and status codes: https://docs.didit.me/getting-started/api-authentication. A wrong or revoked key returns 401, a missing scope 403, and a session outside the key's scope 404.
- Index for agents (find update-status and delete here): https://docs.didit.me/llms.txt

## 13. Lessons from Vital Clone

1. **A screenshot leaked the API key.** It was taken right after creation, so the key had to be rotated. Use Copy + clipboard only.
2. **Rotating a key keeps the OLD secret valid for about 24h** ("Rotating" status). Revoking kills old and new secrets at once.
3. **The webhook URL got pasted into `DIDIT_WEBHOOK_SECRET`**, and every webhook returned 401. Comparing the secret's sha256 against the URL found it. The signing secret is a random string, shown under Webhooks → endpoint → Signing secret.
4. **Revealing the signing secret requires 2FA** on the Didit account. Only the human can add an authenticator or passkey.
5. **Didit's test event is the proof.** Its "Copy as cURL" shows the exact signing recipe: HMAC of the compact raw JSON body. If our check fails while the timestamp is current, the secret is wrong, not the code.
6. **`DIDIT_ENFORCE` is global.** If gated backend code is live while the old frontend is still on the site, turning it on blocks real users who can't verify. Merge the frontend first, publish the policy, then enforce. The same applies to always-on gates at deploy time (§9 step 3).
7. **Consent text and accepted documents must agree.** A tax card passed while the consent text promised only passport, licence or national ID. Fix both the workflow **and** the server (`isRefusedDocument`), because the workflow can be edited later.
8. **Least privilege:** Media read wasn't needed, and decisions still work without it.
9. **There's no "3650-day face template" setting.** Retention is capped by plan (Free = 1 year). Design the re-check fallback to a full ID check.
10. **The Sandbox toggle may be blocked on the account.** In that case everything is Live and billed, so keep the test list short and planned.
11. **Prod SQL from a git worktree fails** with "project not linked". Run `supabase db query --linked` from the linked main checkout.
12. **Didit's webhook docs prefer `X-Signature-V2`** (canonical JSON). Raw-body `X-Signature` is fine **only** if you read `await req.text()` before parsing, which Supabase Edge allows.
13. **RLS let members mark themselves verified.** Owners could update their own legacy-contact row to `verified`, and members could clear `voice_model_id` / the Live photo columns to skip a check. Guard every unlocking column with a trigger (§5).
14. **A re-check date in a member-readable table isn't hidden.** VC moved it out of `user_settings` into the server-only `identity_face_schedule`, and `/status` never returns it.
15. **Deleting someone's only approved ID check is destructive.** An admin deleted a successor's approved check during testing, and the successor had to redo the full ID check (Didit erased the reference face too). That's why delete now asks for confirmation with warnings, and **Clear** exists for "verify again" without erasing.
16. **Admins couldn't find the review queue**, and Didit kept showing "In Review" after our admin decided. Show pending checks where admins already work (VC: Legacy Verify and Custody, with a sidebar count), email the person, and PATCH the Didit status.
17. **Didit returns the existing unfinished session** for the same workflow + `vendor_data` instead of a new one. Handle the duplicate `session_id` (§6.2), and for link-based flows, hand back an unfinished session younger than 24h instead of paying for another.
18. **Cap spend on anything a signed-out person can trigger.** VC's invitation checks have a per-IP limit, 3 sessions per link, and a global daily cap (`DIDIT_INVITE_DAILY_CAP`, default 100).
19. **One email per Didit organization membership.** A second org (FPD) needs a different email for the same developer.
20. **The agent may be blocked from merging or deploying to prod** by the auto-mode classifier even after the user says yes. Then the user runs the merge/deploy themselves; give them the exact command.
