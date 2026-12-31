/**
 * ContactAcceptPage — where a Legacy or Guardian Contact's emailed invite
 * lands (/contact-accept/:token; routes/contactAccess.ts, migration 046).
 *
 * Accepting links the contact row to the signed-in Final Pass Down login, so
 * the person named can later open what was shared at /access. Signed out, the
 * page offers sign in or sign-up and comes back here afterwards.
 *
 * Since 12-16 the email has "Yes, I accept" (?answer=yes) and "No, I decline"
 * (?answer=no). Declining needs no sign-in.
 *
 * Since 12-19 (item 12) the order is: Accept → sign in or create a sign-in →
 * verify with Didit → only then accept. The ID stays on this sign-in, so
 * buying a plan later doesn't ask for it again, and someone whose ID is
 * already on file only scans their face (client 12-31). All within 7 days of
 * the email, or the invitation is cancelled.
 */
import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Shield, Users, TriangleAlert, LoaderCircle, CheckCircle, LogIn, UserPlus, XCircle, ShieldCheck, Clock, Lock } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { signOut } from "../services/auth";
import {
  acceptContactInvite, checkContactInvite, declineContactInvite, getPublicInvite,
  type AcceptResult, type InviteCheck, type InviteProblem, type PublicInvite,
} from "../services/contactAccess";
import { IdentityVerifyDialog } from "./identity/IdentityVerifyDialog";
import { getIdentityStatus, reviewReasonText, type IdentityStatus } from "../services/identityApi";

const TEXT = "#EFF2F9";
const MUTED = "#A3ADC9";
const ACCENT = "#5B6EE1";
const POS = "#5FBE91";
const NEG = "#D06B6B";
const LEGACY = "#6FAE8B";
const GUARDIAN = "#D99A6B";

const CSS = `
.fpd-caccept{min-height:100%;display:flex;align-items:flex-start;justify-content:center;padding:64px 20px;background:radial-gradient(1200px 460px at 60% -140px,rgba(91,110,225,0.10),transparent 70%),#070A12;font-family:var(--font-body);}
.fpd-caccept .panel{width:100%;max-width:480px;background:#101728;border:1px solid rgba(255,255,255,0.08);border-radius:22px;padding:30px 28px;}
.fpd-caccept .ico{width:52px;height:52px;border-radius:16px;display:flex;align-items:center;justify-content:center;margin-bottom:16px;}
.fpd-caccept h2{font-family:var(--font-display);font-size:24px;font-weight:700;color:${TEXT};margin:0 0 8px;letter-spacing:-0.01em;}
.fpd-caccept p{color:${MUTED};font-size:15.5px;line-height:1.65;margin:0 0 18px;}
.fpd-caccept button.go{width:100%;padding:13px;border-radius:14px;border:none;cursor:pointer;font-family:var(--font-body);font-size:16px;font-weight:700;color:#fff;display:flex;align-items:center;justify-content:center;gap:8px;background:linear-gradient(180deg,#7E6BD8,${ACCENT});margin-bottom:10px;}
.fpd-caccept button.go.alt{background:rgba(91,110,225,0.14);border:1px solid rgba(91,110,225,0.4);}
.fpd-caccept button.go:disabled{opacity:.55;cursor:not-allowed;}
.fpd-caccept button.link{display:block;margin:16px auto 0;background:none;border:none;cursor:pointer;color:#AEB9F5;font-size:14.5px;font-family:var(--font-body);text-decoration:underline;text-underline-offset:3px;}
.fpd-caccept .err{color:#FC8181;font-size:14.5px;margin:0 0 12px;}
@media (max-width:640px){.fpd-caccept{padding:28px 16px;} .fpd-caccept .panel{padding:24px 20px;}}
`;

const PROBLEM_TEXT: Record<InviteProblem, { title: string; body: string }> = {
  invalid:      { title: "This invite link isn't valid", body: "It may have been copied incompletely, or a newer invite replaced it. Open the most recent email, or ask the person who named you to send the invite again." },
  expired:      { title: "This invite has expired", body: "This link is too old to use. Ask the person who named you to send the invite again from their Contacts page." },
  own_account:  { title: "This is your own account", body: "You're signed in to the account that sent this invite. Sign out, then sign in as the person who was invited (or create their sign-in)." },
  linked_other: { title: "Already accepted on another sign-in", body: "This invitation was accepted by a different Final Pass Down sign-in. If that wasn't you, contact Final Pass Down support." },
  declined:     { title: "You declined this invitation", body: "Your answer was saved and the person who named you was told. If you change your mind, ask them to send the invitation again." },
  cancelled:    { title: "This invitation was cancelled", body: "The identity check and acceptance weren't finished within 7 days of the invitation, so it was cancelled. Ask the person who named you to send it again." },
  wrong_account: { title: "This invitation is for someone else", body: "You're signed in with a different email address than the one this invitation was sent to." },
  already_connected: { title: "You're already connected", body: "You already have this role for the person who named you, so there is nothing more to accept." },
  id_required:  { title: "Please verify your identity first", body: "You can accept once your identity check has passed." },
};

const fmtDay = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "";

export function ContactAcceptPage({ token }: { token: string }) {
  const { authUser, loading } = useAuth();
  const navigate = useNavigate();
  const [check, setCheck] = useState<InviteCheck | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<Extract<AcceptResult, { ok: true }> | null>(null);
  const [verifyOpen, setVerifyOpen] = useState(false);
  // Step 1's state: the latest ID check on this sign-in (pending, in review…).
  const [idStatus, setIdStatus] = useState<IdentityStatus | null>(null);
  // Known only once asked: until then no "Verify" button, or someone whose ID
  // is with our team starts a second check (client 12-27).
  const [idAsked, setIdAsked] = useState(false);
  const sawApproved = useRef(false);
  const here = encodeURIComponent(`/contact-accept/${token}`);
  const [answer, setAnswer] = useState(() => new URLSearchParams(window.location.search).get("answer"));
  // "No, I decline": no sign-in needed.
  const [pub, setPub] = useState<PublicInvite | null>(null);
  const [declined, setDeclined] = useState(false);

  useEffect(() => {
    // Signed out, it only names the address to use, so a failure is ignored.
    if (answer !== "no" && (loading || authUser)) return;
    getPublicInvite(token).then(setPub).catch(e => { if (answer === "no") setLoadErr((e as Error).message); });
  }, [answer, token, loading, authUser]);

  // Once the invite is on screen, a failed refresh keeps it (a copy, so the
  // effects below still ask again) instead of replacing the page with an error.
  const reloadCheck = () => checkContactInvite(token).then(setCheck).catch(e => {
    if (check) setCheck(prev => prev && { ...prev }); else setLoadErr((e as Error).message);
  });
  useEffect(() => {
    if (!authUser || answer === "no") return;
    void reloadCheck();
  }, [authUser, token, answer]);
  // Someone who accepted before contacts had to verify, and opens a re-sent
  // invitation, still gets the ID step: only a verified contact is finished.
  const mustVerify = !!check && "ok" in check && check.ok && !!check.idRequired && !check.idOnFile && !check.verified;
  // Reloaded with every check of the invite, so "in progress" never goes stale.
  useEffect(() => {
    if (!mustVerify) { setIdStatus(null); setIdAsked(false); return; }
    let alive = true;
    getIdentityStatus({ purpose: "contact_invite" }).then(s => {
      if (!alive) return;
      setIdStatus(s);
      // Approved since the invite was loaded: ask for the invite again, once.
      if (s.satisfied && !sawApproved.current) { sawApproved.current = true; void reloadCheck(); }
    }).catch(() => {
      if (alive) setIdStatus(prev => prev && { ...prev }); // keep what's shown, and ask again below
    }).finally(() => { if (alive) setIdAsked(true); });
    return () => { alive = false; };
  }, [mustVerify, check]);
  // Ask again while a check started in the last half hour has no result yet.
  useEffect(() => {
    const latest = idStatus?.latest;
    if (latest?.status !== "pending" || Date.now() - Date.parse(latest.createdAt) > 30 * 60_000) return;
    const t = setTimeout(() => void reloadCheck(), 6000);
    return () => clearTimeout(t);
  }, [idStatus]);

  const accept = async () => {
    setErr("");
    setBusy(true);
    try {
      const r = await acceptContactInvite(token);
      // The ID check isn't approved yet: back to step 1.
      if (!r.ok && r.problem === "id_required") { setErr(PROBLEM_TEXT.id_required.body); await reloadCheck(); }
      else if (!r.ok) setCheck(r);
      else setDone(r);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };

  const decline = async () => {
    setErr("");
    setBusy(true);
    try {
      const r = await declineContactInvite(token);
      if (r.ok) setDeclined(true);
      else if (r.problem === "verified") setErr("You already accepted and verified this invitation, so it can't be declined here. Contact Final Pass Down support to step down.");
      else setPub({ ok: false, problem: (r.problem ?? "invalid") as InviteProblem });
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };

  const icon = (color: string, node: React.ReactNode) => (
    <div className="ico" style={{ background: `${color}1F`, border: `1px solid ${color}55`, color }}>{node}</div>
  );

  let body: React.ReactNode;
  if (answer === "no") {
    if (declined) {
      body = (
        <>
          {icon(MUTED, <XCircle size={22} />)}
          <h2>You declined the invitation</h2>
          <p>Thank you for letting us know. Your answer is saved, and {pub?.ownerName ?? "the person who named you"} has been told. Nothing else is needed.</p>
        </>
      );
    } else if (loadErr) {
      body = (<>{icon(NEG, <TriangleAlert size={22} />)}<h2>Couldn't check this invite</h2><p>{loadErr}</p></>);
    } else if (!pub) {
      body = <p>Checking your invitation…</p>;
    } else if (!pub.ok) {
      const pr = PROBLEM_TEXT[(pub.problem ?? "invalid") as InviteProblem] ?? PROBLEM_TEXT.invalid;
      body = (<>{icon(NEG, <TriangleAlert size={22} />)}<h2>{pr.title}</h2><p>{pr.body}</p></>);
    } else {
      const legacy = pub.kind === "legacy";
      body = (
        <>
          {icon(NEG, <XCircle size={22} />)}
          <h2>Decline {pub.ownerName}'s invitation?</h2>
          <p>
            {pub.ownerName} named you as their {legacy ? "Legacy Contact" : "Guardian Contact"}. If you decline, you won't be
            given any access, {pub.ownerName} is told, and your answer is kept on record.
          </p>
          {err && <div className="err">{err}</div>}
          <button className="go" style={{ background: "linear-gradient(180deg,#D97C7C,#B45454)" }} onClick={decline} disabled={busy}>
            {busy ? <><LoaderCircle size={16} className="animate-spin" /> Saving…</> : <>No, I decline</>}
          </button>
          <button className="go alt" onClick={() => setAnswer("yes")} disabled={busy}>I'd like to accept instead</button>
        </>
      );
    }
  } else if (loading) {
    body = <p>Loading…</p>;
  } else if (!authUser) {
    body = (
      <>
        {icon(ACCENT, <LogIn size={22} />)}
        <h2>Accept your invitation</h2>
        <p>You were named as a trusted contact on Final Pass Down. Sign in, or create a sign-in, to connect this invitation to you. You won't be asked to pay.</p>
        <p>We put security first: after signing in you verify your identity with a photo ID and a selfie, then accept. If we verified you before, it's only the selfie. Please do it right away: you have 7 days from the invitation. You must be 18 or older.</p>
        {pub?.invitedEmail && <p>Use the email address this invitation was sent to: <strong style={{ color: TEXT }}>{pub.invitedEmail}</strong></p>}
        <button className="go" onClick={() => navigate(`/login?next=${here}`)}><LogIn size={16} /> Sign in</button>
        <button className="go alt" onClick={() => navigate(`/signup?next=${here}`)}><UserPlus size={16} /> Create a sign-in</button>
        <p style={{ fontSize: 13.5, margin: "8px 0 0" }}>If sign-up asks you to confirm your email, open this invite link again afterwards.</p>
        <button className="link" onClick={() => setAnswer("no")}>No, I decline this invitation</button>
      </>
    );
  } else if (loadErr) {
    body = (
      <>
        {icon(NEG, <TriangleAlert size={22} />)}
        <h2>Couldn't check this invite</h2>
        <p>{loadErr}</p>
      </>
    );
  } else if (!check) {
    body = <p>Checking your invitation…</p>;
  } else if ("problem" in check) {
    body = (
      <>
        {icon(NEG, <TriangleAlert size={22} />)}
        <h2>{(PROBLEM_TEXT[check.problem] ?? PROBLEM_TEXT.invalid).title}</h2>
        <p>{(PROBLEM_TEXT[check.problem] ?? PROBLEM_TEXT.invalid).body}</p>
        {check.problem === "wrong_account" && (
          <p>
            {check.invitedEmail && <>Invitation sent to: <strong style={{ color: TEXT }}>{check.invitedEmail}</strong><br/></>}
            Signed in as: <strong style={{ color: TEXT, overflowWrap: "anywhere" }}>{authUser.email}</strong>
          </p>
        )}
        {check.problem === "own_account" || check.problem === "wrong_account"
          ? <button className="go" onClick={async () => { await signOut(); navigate(`/login?next=${here}`); }}>Sign out and switch</button>
          : <button className="go" onClick={() => navigate("/access")}>Go to Shared with me</button>}
      </>
    );
  } else if (done || (check.alreadyAccepted && (check.verified || !check.idRequired))) {
    body = (
      <>
        {icon(POS, <CheckCircle size={22} />)}
        <h2>You're connected</h2>
        <p>
          {check.kind === "legacy"
            ? `You're ${check.ownerName}'s Legacy Contact. Nothing is shared with you today. If the time comes and the claim is approved, their Legacy Vault opens under "Shared with me" on this sign-in.`
            : done?.verified || check.verified
              ? `You're ${check.ownerName}'s Guardian Contact. The folders they chose are under "Shared with me", view-only.`
              : `You're ${check.ownerName}'s Guardian Contact. Once your identity is verified, the folders they chose appear under "Shared with me", view-only.`}
        </p>
        <button className="go" onClick={() => navigate("/access")}>Go to Shared with me</button>
      </>
    );
  } else {
    const legacy = check.kind === "legacy";
    body = (
      <>
        {icon(legacy ? LEGACY : GUARDIAN, legacy ? <Shield size={22} /> : <Users size={22} />)}
        <h2>{check.ownerName} named you their {legacy ? "Legacy Contact" : "Guardian Contact"}</h2>
        <p>
          Hi {check.contactName}. Accepting connects this role to the sign-in you're using now
          ({authUser.email}). {legacy
            ? "Their vault is shared only after their passing is verified and the claim is approved."
            : "You'll get view-only access to the folders they chose, after our team verifies you."}
        </p>
        {err && <div className="err">{err}</div>}
        {mustVerify ? (() => {
          const latest = idStatus?.latest;
          if (!idAsked) return <p><LoaderCircle size={15} className="animate-spin" style={{ display: "inline", verticalAlign: -2, marginRight: 6 }} />Checking your identity status…</p>;
          if (latest?.status === "in_review") return (
            <>
              <div style={{ fontWeight: 700, color: "#E6C07B", margin: "0 0 6px" }}><Clock size={15} style={{ display: "inline", verticalAlign: -2, marginRight: 6 }} />Your ID is with our team</div>
              <p>{reviewReasonText(latest.reviewReason) ?? "Your identity check is being reviewed by our team."} You don't need to scan it again. We'll email you when it's decided; then open this invitation again to accept.</p>
            </>
          );
          const due = check.identityDueAt ? ` by ${fmtDay(check.identityDueAt)}` : check.alreadyAccepted ? "" : ` within ${check.idDays ?? 7} days of the invitation`;
          return (
            <>
              <div style={{ fontWeight: 700, color: TEXT, margin: "0 0 6px" }}>Step 1 of 2: verify your identity</div>
              {check.faceOnly ? (
                <p style={{ margin: "0 0 14px" }}>
                  We put security first. We verified your ID before, so you only need a quick selfie (about 30 seconds), then accept.{" "}
                  {due ? `Please do it now: it must be done${due}, or the invitation is cancelled.` : "Please do it now to finish accepting."}
                </p>
              ) : (
                <p style={{ margin: "0 0 14px" }}>
                  We put security first. Verify with a photo ID (passport, driving licence or national ID card) and a selfie, then accept. You must be 18 or older.{" "}
                  {due ? `Please do it now: it must be done${due}, or the invitation is cancelled.` : "Please do it now to finish accepting."}
                </p>
              )}
              {latest?.status === "pending" ? (
                <p style={{ color: "#E6C07B" }}><Clock size={14} style={{ verticalAlign: -2, marginRight: 6 }} />A check is in progress. If you finished it, it updates in a few seconds.
                  <button className="link" style={{ display: "inline", margin: "0 0 0 6px" }} onClick={() => void reloadCheck()}>Check again</button></p>
              ) : latest?.status === "declined" ? (
                <p className="err">{reviewReasonText(latest.reviewReason) ?? "Your last check didn't pass."}{latest.reviewReason === "under_18" ? "" : " You can try again."}</p>
              ) : null}
              {latest?.status === "pending" ? (
                <button className="link" style={{ margin: "0 0 6px" }} onClick={() => setVerifyOpen(true)} disabled={busy}>I didn't finish it, start again</button>
              ) : latest?.reviewReason !== "under_18" && (
                <button className="go" onClick={() => setVerifyOpen(true)} disabled={busy}><ShieldCheck size={16} /> Verify my identity</button>
              )}
              <div style={{ fontWeight: 700, color: MUTED, margin: "14px 0 8px" }}>Step 2 of 2: accept</div>
              <button className="go" disabled><Lock size={15} /> Yes, I accept (verify first)</button>
              <IdentityVerifyDialog open={verifyOpen} onClose={() => { setVerifyOpen(false); void reloadCheck(); }} purpose="contact_invite"
                returnPath={`/contact-accept/${token}`} onSatisfied={() => void reloadCheck()} />
            </>
          );
        })() : (
          <>
            {check.idRequired && (
              <p style={{ color: POS }}><CheckCircle size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Your identity is verified. You can accept now.</p>
            )}
            <button className="go" onClick={accept} disabled={busy}>
              {busy ? <><LoaderCircle size={16} className="animate-spin" /> Accepting…</> : <>Yes, I accept</>}
            </button>
          </>
        )}
        <button className="go alt" onClick={() => setAnswer("no")} disabled={busy}>No, I decline</button>
        <button className="link" onClick={async () => { await signOut(); navigate(`/login?next=${here}`); }}>Not you? Use a different sign-in</button>
      </>
    );
  }

  return (
    <div className="fpd-caccept">
      <style>{CSS}</style>
      <div className="panel">{body}</div>
    </div>
  );
}
