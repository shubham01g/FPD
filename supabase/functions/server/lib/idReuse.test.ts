// An ID is scanned once, wherever that happened (client 12-31, 01-01). Runs the
// real claimIdentity.ts and identity.ts against a small in-memory stand-in for
// the database's REST API and for Didit: no network, no real data.
//   npx deno test --allow-env --no-config lib/idReuse.test.ts
Deno.env.set("SUPABASE_URL", "http://db.test");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test");
Deno.env.set("DIDIT_API_KEY", "test");
Deno.env.set("DIDIT_KYC_WORKFLOW_ID", "wf-kyc");
Deno.env.set("DIDIT_BIOMETRIC_WORKFLOW_ID", "wf-face");
Deno.env.set("IDENTITY_HASH_PEPPER", "pepper");

type Row = Record<string, any>;
let db: Record<string, Row[]> = {};
/** Didit: sessions by id, and the vendor_data that have a stored face. */
let sessions: Record<string, { workflow: string; vendor: string; decision: Row }> = {};
let faces = new Set<string>();
let erased: string[] = [];
let n = 0;
const UNIQUE: Record<string, string> = { identity_verifications: "didit_session_id", legacy_claim_identity: "didit_session_id", identity_schedule: "user_id" };

function matches(row: Row, col: string, expr: string): boolean {
  if (expr.startsWith("not.")) return !matches(row, col, expr.slice(4));
  const dot = expr.indexOf("."), op = expr.slice(0, dot), val = expr.slice(dot + 1), v = row[col] ?? null;
  const list = () => val.replace(/^\(|\)$/g, "").split(",").map((x) => x.replace(/^"|"$/g, ""));
  switch (op) {
    case "eq": return v !== null && String(v) === val;
    case "neq": return v !== null && String(v) !== val;
    case "in": return v !== null && list().includes(String(v));
    case "is": return val === "null" ? v === null : String(v) === val;
    case "gte": return v !== null && Date.parse(v) >= Date.parse(val);
    case "ilike": return v !== null && String(v).toLowerCase() === val.replace(/\\(.)/g, "$1").toLowerCase();
    default: throw new Error(`test database: unsupported filter ${col}=${expr}`);
  }
}

async function rest(req: Request, url: URL): Promise<Response> {
  const table = url.pathname.split("/").pop()!;
  const rows = db[table] ??= [];
  const SKIP = new Set(["select", "order", "limit", "on_conflict", "columns", "or"]);
  const hit = (r: Row) => [...url.searchParams].every(([k, v]) => SKIP.has(k) || matches(r, k, v));
  const reply = (out: Row[]) => {
    if ((req.headers.get("Accept") ?? "").includes("vnd.pgrst.object")) {
      return out.length === 1 ? Response.json(out[0]) : Response.json({ code: "PGRST116", message: "no rows", details: "0 rows" }, { status: 406 });
    }
    return Response.json(out, { headers: { "content-range": `0-0/${out.length}` } });
  };
  if (req.method === "GET" || req.method === "HEAD") {
    let out = rows.filter(hit);
    const [col, dir] = (url.searchParams.get("order") ?? "").split(".");
    if (col) out = out.toSorted((a, b) => String(a[col] ?? "").localeCompare(String(b[col] ?? "")) * (dir === "desc" ? -1 : 1));
    out = out.slice(0, Number(url.searchParams.get("limit") ?? 1000));
    return req.method === "HEAD" ? new Response(null, { headers: { "content-range": `*/${out.length}` } }) : reply(out);
  }
  if (req.method === "POST") {
    const body = await req.json(), added: Row[] = [];
    for (const r of Array.isArray(body) ? body : [body]) {
      const key = UNIQUE[table], dup = key && r[key] && rows.find((x) => x[key] === r[key]);
      if (dup && (req.headers.get("Prefer") ?? "").includes("merge-duplicates")) { Object.assign(dup, r); continue; }
      if (dup) return Response.json({ code: "23505", message: "duplicate" }, { status: 409 });
      const at = new Date(Date.now() + n++).toISOString();
      const row = { id: `${table}-${n}`, status: "pending", created_at: at, updated_at: at, ...r };
      rows.push(row); added.push(row);
    }
    return reply(added);
  }
  if (req.method === "PATCH") {
    const patch = await req.json(), out = rows.filter(hit);
    for (const r of out) Object.assign(r, patch);
    return reply(out);
  }
  const gone = rows.filter(hit);
  db[table] = rows.filter((r) => !gone.includes(r));
  return reply(gone);
}

globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(input, init), url = new URL(req.url);
  if (url.host === "db.test") return await rest(req, url);
  if (url.host !== "verification.didit.me") throw new Error(`unexpected request to ${url.host}`);
  if (req.method === "POST") {
    const b = await req.json();
    if (b.workflow_id === "wf-face" && !faces.has(b.vendor_data)) return Response.json({ detail: "no face" }, { status: 400 });
    // Like Didit: an unfinished check of the same person is handed back.
    const open = Object.entries(sessions).find(([, x]) => x.workflow === b.workflow_id && x.vendor === b.vendor_data && x.decision.status === "Not Started");
    if (open) return Response.json({ session_id: open[0], url: `https://didit/${open[0]}`, status: "Not Started" }, { status: 201 });
    const id = `s${++n}`;
    sessions[id] = { workflow: b.workflow_id, vendor: b.vendor_data, decision: { status: "Not Started" } };
    return Response.json({ session_id: id, url: `https://didit/${id}`, status: "Not Started" }, { status: 201 });
  }
  const id = url.pathname.split("/")[3];
  if (req.method === "DELETE") { erased.push(id); faces.delete(sessions[id]?.vendor); return new Response(null, { status: 204 }); }
  return Response.json(sessions[id].decision);
};

const { applyClaimDecision, eraseClaimIdentityData, publicClaimIdentity, startClaimIdentity } = await import("./claimIdentity.ts");
const { adoptClaimScan, applyDecision, identityVerifiedAt, kycOnFile, referenceFor, verifiedForInvite } = await import("./identity.ts");

function eq(a: unknown, b: unknown, msg: string) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); }
const test = (name: string, fn: () => Promise<void>) => Deno.test({ name, sanitizeOps: false, sanitizeResources: false, fn });

const ID = (name: string, number = "X1", dob = "1980-01-02") => ({
  status: "Approved", liveness_checks: [{ status: "Approved", score: 99 }], face_matches: [{ status: "Approved", score: 95 }],
  id_verifications: [{ document_type: "Passport", issuing_state: "USA", full_name: name, date_of_birth: dob, document_number: number }],
});
const FACE = { status: "Approved", liveness_checks: [{ status: "Approved", score: 99 }], face_matches: [{ status: "Approved", score: 95 }] };
const WRONG_FACE = { status: "Declined", liveness_checks: [{ status: "Approved", score: 99 }], face_matches: [{ status: "Declined", score: 3 }] };

/** Ann Lee is the Legacy Contact of two members and has no sign-in. */
function reset() {
  sessions = {}; faces = new Set(); erased = [];
  db = {
    users: [{ id: "owner1", email: "o1@x.com", full_name: "Owner One" }, { id: "owner2", email: "o2@x.com", full_name: "Owner Two" }],
    contacts: [
      { id: "c1", owner_user_id: "owner1", contact_user_id: null, email: "Ann@x.com ", full_name: "Ann Lee", contact_type: "legacy" },
      { id: "c2", owner_user_id: "owner2", contact_user_id: null, email: "ann@x.com", full_name: "Ann Lee", contact_type: "legacy" },
    ],
    legacy_claims: [
      { id: "k1", owner_user_id: "owner1", contact_id: "c1", claimant_name: "Ann Lee" },
      { id: "k2", owner_user_id: "owner2", contact_id: "c2", claimant_name: "Ann Lee" },
    ],
  };
}
const K1 = { id: "k1", contact_id: "c1" }, K2 = { id: "k2", contact_id: "c2" }, ann = { id: "ann", email: "ann@x.com" };
const newest = (claim: string) => db.legacy_claim_identity.filter((r) => r.claim_id === claim).at(-1)!;

async function claimCheck(claim: typeof K1, decision: Row) {
  const r = await startClaimIdentity(claim, "I agree", "https://site");
  if (!r.ok || r.satisfied) throw new Error(`claim check not started: ${JSON.stringify(r)}`);
  const row = newest(claim.id), s = sessions[row.didit_session_id];
  const used = { workflow: row.workflow, sent: s.workflow, vendor: s.vendor };
  s.decision = decision;
  const out = await applyClaimDecision({ ...row } as any, decision);
  if (out.workflow === "kyc" && decision.status === "Approved") faces.add(s.vendor);
  return { ...used, status: out.status, reason: out.review_reason };
}
async function memberFace(purpose: string, decision: Row) {
  const ref = (await referenceFor(ann, purpose))!;
  const row = { id: `m${++n}`, user_id: "ann", purpose, workflow: "biometric", vendor_data: ref.vendorData, status: "pending", created_at: new Date().toISOString(), didit_session_id: `f${n}` };
  (db.identity_verifications ??= []).push(row);
  return (await applyDecision({ ...row } as any, decision))!;
}
const signUp = () => db.users.push({ id: "ann", email: "ann@x.com", full_name: "Ann Lee" });

test("a first-time claimant scans ID + face; their next claim is only the face", async () => {
  reset();
  eq((await publicClaimIdentity(K1)).faceOnly, false, "first claim page");
  eq(await claimCheck(K1, ID("Ann Lee")), { workflow: "kyc", sent: "wf-kyc", vendor: "claim:k1", status: "approved", reason: null }, "first claim");
  eq((await startClaimIdentity(K1, "I agree", "https://site")), { ok: true, satisfied: true }, "same claim again: nothing to scan");
  eq((await publicClaimIdentity(K2)).faceOnly, true, "second claim page");
  eq(await claimCheck(K2, FACE), { workflow: "biometric", sent: "wf-face", vendor: "claim:k1", status: "approved", reason: null }, "second claim");
  eq(newest("k2").full_name, "Ann Lee", "the reviewer sees the name on the scanned ID");
});

test("a shared address: another name scans their ID, and so does someone whose face didn't match", async () => {
  reset();
  await claimCheck(K1, ID("Ann Lee"));
  db.contacts[1].full_name = "Robert Stone";
  eq((await publicClaimIdentity(K2)).faceOnly, false, "another name");
  db.contacts[1].full_name = "Mary Lee";
  eq((await claimCheck(K2, WRONG_FACE)).status, "declined", "Ann's ID, Mary's face");
  eq((await publicClaimIdentity(K2)).faceOnly, false, "after that: ID + face");
  eq((await claimCheck(K2, ID("Mary Lee", "Y2"))).status, "approved", "Mary's own ID");
});

test("Didit no longer has the face: full ID check", async () => {
  reset();
  await claimCheck(K1, ID("Ann Lee"));
  faces.clear();
  eq(await claimCheck(K2, ID("Ann Lee")), { workflow: "kyc", sent: "wf-kyc", vendor: "claim:k2", status: "approved", reason: null }, "fallback");
  eq(newest("k2").reference_claim_check_id, null, "no reference kept");
});

test("a claim scan that wasn't a clean pass is not reused", async () => {
  reset();
  eq((await claimCheck(K1, ID("Somebody Else"))).status, "in_review", "name differs");
  eq((await publicClaimIdentity(K2)).faceOnly, false, "next claim");
});

test("a member who never connected the contact: face only, but never the account holder's own ID", async () => {
  reset(); signUp(); faces.add("ann");
  db.identity_verifications = [{ id: "v1", user_id: "ann", workflow: "kyc", vendor_data: "ann", status: "approved", didit_status: "Approved", full_name: "Ann Lee", date_of_birth: "1980-01-02", doc_number_hash: "h", decided_at: "2026-12-30T00:00:00Z" }];
  eq((await claimCheck(K1, FACE)).vendor, "ann", "matched to the account's ID");
  eq(newest("k1").reference_id, "v1", "reference");
  reset();
  db.contacts[0].email = "o1@x.com"; db.contacts[0].full_name = "Owner One";
  db.identity_verifications = [{ id: "v1", user_id: "owner1", workflow: "kyc", vendor_data: "owner1", status: "approved", didit_status: "Approved", full_name: "Owner One", decided_at: "2026-12-30T00:00:00Z" }];
  eq((await publicClaimIdentity(K1)).faceOnly, false, "the holder's address on the contact");
});

test("invited after a claim: one selfie verifies them, and the ID is now on their account", async () => {
  reset();
  eq(await referenceFor(ann, "contact_invite"), null, "someone new scans their ID");
  await claimCheck(K1, ID("Ann Lee"));
  signUp();
  const sentAt = new Date(Date.now() - 1000).toISOString();
  eq(await verifiedForInvite("ann", sentAt), false, "nothing is skipped: the selfie is still needed");
  eq((await memberFace("contact_invite", FACE)).status, "approved", "selfie");
  eq(await verifiedForInvite("ann", sentAt), true, "invitation check passed");
  eq((await kycOnFile("ann"))?.vendor_data, "claim:k1", "ID on file");
  eq(await adoptClaimScan({ user_id: "ann", workflow: "biometric", vendor_data: "claim:k1", purpose: "contact_invite" }), true, "again");
  eq(db.identity_verifications.filter((r) => r.workflow === "kyc").length, 1, "added once");
  await eraseClaimIdentityData("owner1");
  eq(erased, [], "the first owner's account is deleted: Ann's ID stays, it is hers now");
});

test("a selfie that doesn't match never verifies the account, and the ID is asked next", async () => {
  reset();
  await claimCheck(K1, ID("Ann Lee"));
  signUp();
  eq((await memberFace("contact_invite", WRONG_FACE)).status, "declined", "selfie");
  eq(await identityVerifiedAt("ann"), null, "not verified");
  eq(await referenceFor(ann, "contact_invite"), null, "full ID next");
});

test("the claim was deleted during the selfie: declined, not approved", async () => {
  reset();
  await claimCheck(K1, ID("Ann Lee"));
  signUp(); db.identity_verifications = [];
  const row = { id: "m1", user_id: "ann", purpose: "onboarding", workflow: "biometric", vendor_data: "claim:k1", status: "pending" };
  db.identity_verifications.push(row); db.legacy_claim_identity = [];
  eq((await applyDecision({ ...row } as any, FACE))?.status, "declined", "nothing to compare with");
  eq(await identityVerifiedAt("ann"), null, "not verified");
});

test("an ID our team cleared, or a document on another account, is not replaced by a claim scan", async () => {
  reset();
  await claimCheck(K1, ID("Ann Lee"));
  signUp();
  db.identity_verifications = [{ id: "v1", user_id: "ann", workflow: "kyc", status: "cleared", didit_status: "Approved" }];
  eq(await referenceFor(ann, "onboarding"), null, "cleared");
  const hash = newest("k1").doc_number_hash;
  db.identity_verifications = [{ id: "v2", user_id: "other", workflow: "kyc", status: "approved", full_name: "Ann Lee", date_of_birth: "1980-01-02", doc_number_hash: hash }];
  eq(await referenceFor(ann, "onboarding"), null, "another account");
  eq((await referenceFor(ann, "contact_invite"))?.vendorData, "claim:k1", "an invitation accepts the same person");
});

test("without an own account, the claimant's ID is erased with the account it belongs to", async () => {
  reset();
  await claimCheck(K1, ID("Ann Lee"));
  await eraseClaimIdentityData("owner1");
  eq(erased, [newest("k1").didit_session_id], "erased at Didit");
});

test("a selfie left unfinished on one claim and picked up on another counts for the one they are on", async () => {
  reset();
  await claimCheck(K1, ID("Ann Lee"));
  db.contacts.push({ id: "c3", owner_user_id: "owner3", contact_user_id: null, email: "ann@x.com", full_name: "Ann Lee", contact_type: "legacy" });
  db.legacy_claims.push({ id: "k3", owner_user_id: "owner3", contact_id: "c3", claimant_name: "Ann Lee" });
  await startClaimIdentity(K2, "I agree", "https://site");
  await startClaimIdentity({ id: "k3", contact_id: "c3" }, "I agree", "https://site");
  const faceRows = db.legacy_claim_identity.filter((r) => r.workflow === "biometric");
  eq(faceRows.map((r) => r.claim_id), ["k3"], "one row, on the claim they are on");
  eq((await publicClaimIdentity(K2)).status, "none", "the other claim starts again");
});
