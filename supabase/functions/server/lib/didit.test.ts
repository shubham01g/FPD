// deno test --no-config supabase/functions/server/lib/didit.test.ts
import {
  checkCountsForGrant,
  checkCountsForInvite,
  claimIdentityOutcome,
  chooseWorkflow,
  deleteWarnings,
  grantAwaitsIdentity,
  hmacHex,
  isPurpose,
  isRefusedDocument,
  isUnderAge,
  mapStatus,
  namesMatch,
  nextCheckAt,
  periodicState,
  PERIODIC_MAX_DAYS,
  PERIODIC_MIN_DAYS,
  recoveryWindowMinutes,
  samePerson,
  summarizeDecision,
  verifyDiditSignature,
} from "./didit.ts";

function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: expected ${e}, got ${a}`);
}
function ok(cond: unknown, label: string) {
  if (!cond) throw new Error(label);
}

const SECRET = "whsec_test_secret";
const BODY = JSON.stringify({ event_id: "evt_1", session_id: "11111111-2222-3333-4444-555555555555", status: "Approved" });

Deno.test("webhook: a correctly signed, fresh delivery passes", async () => {
  const now = 1_765_000_000;
  const sig = await hmacHex(SECRET, BODY);
  ok(await verifyDiditSignature(SECRET, BODY, sig, String(now), now), "fresh");
  ok(await verifyDiditSignature(SECRET, BODY, sig.toUpperCase(), String(now - 299), now), "hex case and 299s skew are fine");
});

Deno.test("webhook: tampered body, wrong secret, stale or missing timestamp are refused", async () => {
  const now = 1_765_000_000;
  const sig = await hmacHex(SECRET, BODY);
  ok(!(await verifyDiditSignature(SECRET, BODY.replace("Approved", "Declined"), sig, String(now), now)), "tampered body");
  ok(!(await verifyDiditSignature("other", BODY, sig, String(now), now)), "wrong secret");
  ok(!(await verifyDiditSignature(SECRET, BODY, sig, String(now - 301), now)), "stale");
  ok(!(await verifyDiditSignature(SECRET, BODY, sig, String(now + 301), now)), "future");
  ok(!(await verifyDiditSignature(SECRET, BODY, sig, null, now)), "no timestamp");
  ok(!(await verifyDiditSignature(SECRET, BODY, null, String(now), now)), "no signature");
  ok(!(await verifyDiditSignature("", BODY, sig, String(now), now)), "no secret configured");
});

Deno.test("webhook: without X-Timestamp, the signed body's timestamp is used", async () => {
  const now = 1_765_000_000;
  const fresh = JSON.stringify({ session_id: "s1", status: "Approved", timestamp: now - 10 });
  const stale = JSON.stringify({ session_id: "s1", status: "Approved", timestamp: now - 400 });
  ok(await verifyDiditSignature(SECRET, fresh, await hmacHex(SECRET, fresh), null, now), "fresh body timestamp");
  ok(!(await verifyDiditSignature(SECRET, stale, await hmacHex(SECRET, stale), null, now)), "stale body timestamp");
  const forged = fresh.replace(String(now - 10), String(now - 5));
  ok(!(await verifyDiditSignature(SECRET, forged, await hmacHex(SECRET, fresh), null, now)), "edited timestamp breaks the signature");
});

Deno.test("names: lenient on nicknames and middle names, strict on strangers", () => {
  ok(namesMatch("Sam Lee", "SAMUEL JAMES LEE"), "shared surname");
  ok(namesMatch("José Álvarez", "JOSE ALVAREZ MARTIN"), "accents");
  ok(namesMatch("Mary O'Brien", "MARY OBRIEN"), "apostrophe");
  ok(!namesMatch("Sarah Connor", "John Smith"), "strangers");
  ok(!namesMatch("", "Linda Patel"), "empty");
  ok(!namesMatch("Linda", null), "null");
});

Deno.test("status mapping", () => {
  eq(mapStatus("Approved"), "approved", "Approved");
  eq(mapStatus("Declined"), "declined", "Declined");
  eq(mapStatus("In Review"), "in_review", "In Review");
  eq(mapStatus("Abandoned"), "abandoned", "Abandoned");
  eq(mapStatus("Kyc Expired"), "expired", "Kyc Expired");
  eq(mapStatus("In Progress"), "pending", "In Progress");
  eq(mapStatus("Not Started"), "pending", "Not Started");
  eq(mapStatus(undefined), "pending", "undefined");
});

Deno.test("decision summary: KYC keeps the summary, never the document number in the clear or an image", () => {
  const s = summarizeDecision({
    status: "Approved",
    id_verifications: [{
      status: "Approved", document_type: "Passport", issuing_state: "USA",
      first_name: "Linda", last_name: "Patel", date_of_birth: "1961-04-02",
      document_number: "x12-345 678",
      portrait_image: "https://didit/presigned-portrait", front_image: "https://didit/presigned-front",
      warnings: [{ feature: "ID_VERIFICATION", risk: "LOW", short_description: "Glare" }],
    }],
    liveness_checks: [{ status: "Approved", score: 97.5, reference_image: "https://didit/presigned-selfie", video_url: "https://didit/presigned-video" }],
    face_matches: [{ status: "Approved", score: 88, source_image: "https://didit/presigned-source", target_image: "https://didit/presigned-target" }],
  });
  eq(s.status, "approved", "status");
  eq(s.fullName, "Linda Patel", "name from first + last");
  eq(s.dateOfBirth, "1961-04-02", "dob");
  eq(s.docNumber, "X12345678", "normalised number");
  eq(s.docType, "Passport", "type");
  eq(s.docCountry, "USA", "country");
  eq(s.livenessScore, 97.5, "liveness");
  eq(s.faceMatchScore, 88, "face");
  eq(s.warnings.length, 1, "warnings");
  ok(s.faceResultsApproved, "face results approved");
  ok(!/presigned|https?:/.test(JSON.stringify(s)), "no image URLs kept");
});

Deno.test("decision summary: biometric needs every face result approved, and at least one", () => {
  ok(!summarizeDecision({ status: "Approved" }).faceResultsApproved, "no results");
  ok(!summarizeDecision({
    status: "Approved",
    liveness_checks: [{ status: "Approved" }],
    face_matches: [{ status: "Declined", score: 12 }],
  }).faceResultsApproved, "a declined face match");
  ok(summarizeDecision({
    status: "Approved",
    liveness_checks: [{ status: "Approved" }],
    face_matches: [{ status: "Approved", score: 91 }],
  }).faceResultsApproved, "all approved");
  ok(summarizeDecision(null).status === "pending", "null decision is pending");
});

Deno.test("admin delete: warns before erasing a member's only ID or a live session", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  const kyc = { status: "approved", workflow: "kyc", didit_status: "Approved", didit_session_id: "s1", created_at: "2026-12-01T00:00:00Z" };
  eq(deleteWarnings({ row: kyc, otherApprovedKyc: false, now }), ["only_approved_id"], "only ID");
  eq(deleteWarnings({ row: kyc, otherApprovedKyc: true, now }), [], "another ID on file");
  eq(deleteWarnings({ row: { ...kyc, status: "in_review" }, otherApprovedKyc: false, now }), ["only_approved_id"], "Didit-approved but in review still counts");
  eq(deleteWarnings({ row: { ...kyc, status: "declined" }, otherApprovedKyc: false, now }), [], "declined");
  eq(deleteWarnings({ row: { ...kyc, workflow: "biometric" }, otherApprovedKyc: false, now }), [], "face re-check");
  const pending = { status: "pending", workflow: "kyc", didit_status: "In Progress", didit_session_id: "s2", created_at: "2026-12-06T08:00:00Z" };
  eq(deleteWarnings({ row: pending, otherApprovedKyc: true, now }), ["session_in_progress"], "in progress");
  eq(deleteWarnings({ row: { ...pending, created_at: "2026-12-01T00:00:00Z" }, otherApprovedKyc: true, now }), [], "old pending");
});

Deno.test("documents without the holder's photo are refused; photo IDs and unknown types pass", () => {
  for (const t of ["Health Insurance Card", "Tax card", "Tax Card", "Social Security Card", "Firearm License", "Weapons Licence"]) {
    ok(isRefusedDocument(t), t);
  }
  for (const t of ["Passport", "Identity Card", "Driver's License", "Driving License", "Residence Permit", "Taxi Licence", "", null, undefined]) {
    ok(!isRefusedDocument(t as string), String(t));
  }
});

Deno.test("emergency recovery: window length, pending grant, fresh check per grant", () => {
  eq(recoveryWindowMinutes(undefined), 2880, "default 48h");
  eq(recoveryWindowMinutes(90), 90, "shorter window kept");
  eq(recoveryWindowMinutes(10_000), 2880, "capped at 48h");
  eq(recoveryWindowMinutes(-5), 2880, "nonsense = 48h");
  eq(recoveryWindowMinutes("abc"), 2880, "string = 48h");

  const grantedAt = "2026-12-10T10:00:00Z";
  ok(grantAwaitsIdentity({ bypass_granted: true, bypass_identity_required: true, bypass_expires_at: null, bypass_granted_at: grantedAt }), "pending grant");
  ok(!grantAwaitsIdentity({ bypass_granted: true, bypass_identity_required: true, bypass_expires_at: "2026-12-12T10:00:00Z" }), "already open");
  ok(!grantAwaitsIdentity({ bypass_granted: true, bypass_identity_required: false, bypass_expires_at: null }), "old-style grant");
  ok(!grantAwaitsIdentity({ bypass_granted: false, bypass_identity_required: true, bypass_expires_at: null }), "revoked");
  ok(!grantAwaitsIdentity(null), "no row");

  ok(checkCountsForGrant("2026-12-10T10:05:00Z", grantedAt), "check after grant counts");
  ok(!checkCountsForGrant("2026-12-10T09:59:59Z", grantedAt), "check before grant does not");
  ok(!checkCountsForGrant(null, grantedAt), "no check time");
  ok(!checkCountsForGrant("2026-12-10T10:05:00Z", null), "no grant time");
});

Deno.test("workflow: first check is the full ID check; recovery with an ID on file is face-only", () => {
  eq(chooseWorkflow({ kycOnFile: false, biometricConfigured: true }), "kyc", "someone new: ID + face");
  eq(chooseWorkflow({ kycOnFile: true, biometricConfigured: true }), "biometric", "ID on file: only the face");
  eq(chooseWorkflow({ kycOnFile: true, biometricConfigured: false }), "kyc", "no biometric workflow set");
  ok(isPurpose("settings") && isPurpose("emergency_recovery") && !isPurpose("live") && !isPurpose(undefined), "purposes");
});

Deno.test("invitation: a verified person still scans their face, someone who just verified isn't asked twice", () => {
  const sentAt = "2026-12-31T10:00:00Z", before = "2026-12-20T10:00:00Z", after = "2026-12-31T10:05:00+00:00";
  eq(checkCountsForInvite({ idVerifiedAt: null, lastVerifiedAt: null, sentAt }), false, "nobody verified yet");
  eq(checkCountsForInvite({ idVerifiedAt: before, lastVerifiedAt: before, sentAt }), false, "verified before the invitation");
  eq(checkCountsForInvite({ idVerifiedAt: before, lastVerifiedAt: after, sentAt }), true, "face check since the invitation");
  eq(checkCountsForInvite({ idVerifiedAt: after, lastVerifiedAt: after, sentAt }), true, "full ID check since the invitation");
  eq(checkCountsForInvite({ idVerifiedAt: null, lastVerifiedAt: after, sentAt }), false, "a face check without an approved ID");
  eq(checkCountsForInvite({ idVerifiedAt: before, lastVerifiedAt: before, sentAt: null }), true, "no date on the invitation");
  ok(isPurpose("periodic"), "periodic is a purpose");
});

Deno.test("monthly check: 20 to 40 days later, random, never the same day of the month", () => {
  const from = new Date("2026-12-19T10:00:00Z");
  const day = 86_400_000;
  eq(nextCheckAt(from, () => 0).getTime() - from.getTime(), PERIODIC_MIN_DAYS * day, "earliest");
  const latest = nextCheckAt(from, () => 0.999999999).getTime() - from.getTime();
  ok(latest < PERIODIC_MAX_DAYS * day && latest > (PERIODIC_MAX_DAYS - 1) * day, "latest stays under 40 days");
  ok(nextCheckAt(from, () => 5).getTime() - from.getTime() < PERIODIC_MAX_DAYS * day, "a bad random number is clamped");
  const days = new Set<number>(), secs = new Set<number>();
  for (let i = 0; i < 200; i++) {
    const d = nextCheckAt(from);
    const gap = d.getTime() - from.getTime();
    ok(gap >= PERIODIC_MIN_DAYS * day && gap < PERIODIC_MAX_DAYS * day, "in range");
    days.add(d.getUTCDate()); secs.add(d.getTime() % 60_000);
  }
  ok(days.size >= 12, `spread over many days of the month (got ${days.size})`);
  ok(secs.size >= 150, "and over the time of day too");
});

Deno.test("monthly check: due on the date, blocks the vault after 3 days", () => {
  const at = "2027-01-10T08:00:00Z", t = Date.parse(at), day = 86_400_000;
  eq(periodicState(at, t - 1000), { due: false, blocked: false, blockAt: null }, "before the date");
  eq(periodicState(null, t), { due: false, blocked: false, blockAt: null }, "no date yet");
  eq(periodicState(at, t), { due: true, blocked: false, blockAt: "2027-01-13T08:00:00.000Z" }, "on the date");
  eq(periodicState(at, t + 3 * day - 1).blocked, false, "still in the grace period");
  eq(periodicState(at, t + 3 * day).blocked, true, "blocked after 3 days");
});

Deno.test("18 or older: the birthday itself counts, unknown dates are not refused", () => {
  const now = new Date("2026-12-27T12:00:00Z");
  eq(isUnderAge("2008-12-28", now), true, "18 tomorrow");
  eq(isUnderAge("2008-12-27", now), false, "18 today");
  eq(isUnderAge("1980-01-01", now), false, "adult");
  eq(isUnderAge("2008-02-29", new Date("2026-02-28T12:00:00Z")), true, "leap day: not yet");
  eq(isUnderAge("2008-02-29", new Date("2026-03-01T12:00:00Z")), false, "leap day: 1 March");
  eq(isUnderAge(null, now), false, "no date");
  eq(isUnderAge("not a date", now), false, "unreadable");
});

Deno.test("same document on two accounts: one person only with the same birth date and name", () => {
  const me = { fullName: "Jane Ann Doe", dateOfBirth: "1980-01-01" };
  ok(samePerson(me, { fullName: "DOE JANE", dateOfBirth: "1980-01-01" }), "same person");
  ok(!samePerson(me, { fullName: "Jane Doe", dateOfBirth: "1981-01-01" }), "other birth date");
  ok(!samePerson(me, { fullName: "Mark Smith", dateOfBirth: "1980-01-01" }), "other name");
  ok(!samePerson({ ...me, dateOfBirth: null }, { fullName: "Jane Doe", dateOfBirth: null }), "no birth date is never a match");
});

Deno.test("legacy claim: a clean pass, and what goes to the claim reviewer instead", () => {
  const pass = { status: "approved", docType: "Passport", dateOfBirth: "1980-05-01", fullName: "Sarah J Doe" };
  const o = { expectedName: "Sarah Doe", holdersDocument: false, faceIncomplete: false };
  const out = (s: Partial<typeof pass>, over: Partial<typeof o> = {}) => claimIdentityOutcome({ ...pass, ...s }, { ...o, ...over });
  eq(out({}), { status: "approved", reviewReason: null }, "clean pass");
  eq(out({}, { expectedName: "Mark Smith" }), { status: "in_review", reviewReason: "name_differs_from_claim" }, "someone else's name");
  eq(out({}, { holdersDocument: true }), { status: "in_review", reviewReason: "document_of_account_holder" }, "the account holder's own ID");
  eq(out({ dateOfBirth: "2015-01-01" }), { status: "declined", reviewReason: "under_18" }, "a child");
  eq(out({ docType: "Tax card" }), { status: "declined", reviewReason: "document_not_accepted" }, "no photo on the document");
  eq(out({}, { faceIncomplete: true }), { status: "in_review", reviewReason: "face_results_incomplete" }, "face check not fully passed");
  eq(out({ status: "declined" }, { faceIncomplete: true }), { status: "declined", reviewReason: null }, "a declined face check stays declined");
  eq(out({ status: "declined" }), { status: "declined", reviewReason: null }, "declined by Didit");
  eq(out({ status: "abandoned" }), { status: "abandoned", reviewReason: null }, "not finished");
  eq(out({ status: "pending" }, { expectedName: "Mark Smith" }), { status: "pending", reviewReason: null }, "still running");
});
