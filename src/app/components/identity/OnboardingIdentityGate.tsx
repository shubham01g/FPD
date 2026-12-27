/* After a new member picks a plan and pays (client 12-16): "We put security
   first on our platform" — one Didit ID + selfie check before the vault
   opens. Required only while Admin → Identity Checks → "New members must
   verify their ID" is on, for members who joined after it was switched on
   (routes/identity.ts GET /onboarding). Fails open: if the check can't be
   asked about (server down, Didit not set up), the member gets their vault.

   Monthly security check (client 12-19, item 2): after that, a short selfie on
   a random date roughly once a month. When it comes due a banner asks for it
   (PeriodicCheckBanner); 3 days later this gate blocks the vault until it
   passes. The date itself never reaches the browser. */
import React, { useCallback, useEffect, useState } from "react";
import { Clock, LogOut, ScanFace, ShieldCheck, X } from "lucide-react";
import { supabase } from "../../services/supabase";
import { SERVER_BASE } from "../../services/serverBase";
import { reviewReasonText } from "../../services/identityApi";
import { IdentityVerifyDialog } from "./IdentityVerifyDialog";

type Latest = { id: string; status: string; reviewReason: string | null; createdAt: string } | null;

export interface PeriodicCheck {
  /** The monthly check is due (and not already waiting for our review). */
  due: boolean;
  /** Due for more than 3 days: the vault stays closed until it passes. */
  blocked: boolean;
  blockAt: string | null;
  inReview: boolean;
  latest: Latest;
}

export interface OnboardingIdentity {
  required: boolean;
  satisfied: boolean;
  latest: Latest;
  periodic?: PeriodicCheck | null;
}

const NOTHING: OnboardingIdentity = { required: false, satisfied: true, latest: null, periodic: null };

/** Must the gate cover the portal? First ID check missing, or the monthly check is past its 3 days. */
export function identityGateBlocks(s: OnboardingIdentity): boolean {
  return s.required && (!s.satisfied || !!s.periodic?.blocked);
}

/** null while loading; { required:false } when nothing is needed or the call failed. */
export function useOnboardingIdentity(userId: string | undefined, hasPlan: boolean) {
  const [state, setState] = useState<OnboardingIdentity | null>(null);
  // A failed refresh keeps the gate as it was: it must not open the vault.
  // A copy, so the effect below still runs and asks again.
  const failed = () => setState(prev => prev?.required ? { ...prev } : NOTHING);
  const load = useCallback(async () => {
    if (!userId || !hasPlan || !SERVER_BASE) { setState(NOTHING); return; }
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { setState(NOTHING); return; }
      const res = await fetch(`${SERVER_BASE}/account/identity/onboarding`, { headers: { Authorization: `Bearer ${session.access_token}` } });
      const body = await res.json().catch(() => null) as OnboardingIdentity | null;
      if (res.ok && body && typeof body.required === "boolean") setState(body); else failed();
    } catch {
      failed();
    }
  }, [userId, hasPlan]);
  useEffect(() => { void load(); }, [load]);
  // "A check is in progress … it updates in a few seconds": ask again while a
  // check started in the last half hour has no result yet.
  useEffect(() => {
    const latest = !state?.required ? null : state.satisfied ? state.periodic?.latest : state.latest;
    if (latest?.status !== "pending" || Date.now() - Date.parse(latest.createdAt) > 30 * 60_000) return;
    const t = setTimeout(() => void load(), 6000);
    return () => clearTimeout(t);
  }, [state, load]);
  return { state, reload: load };
}

const CSS = `
.fpd-onbid{min-height:100%;display:flex;align-items:flex-start;justify-content:center;padding:64px 20px;background:radial-gradient(1200px 460px at 60% -140px,rgba(91,110,225,0.12),transparent 70%),#070A12;font-family:var(--font-body);}
.fpd-onbid .panel{width:100%;max-width:520px;background:#101728;border:1px solid rgba(255,255,255,0.08);border-radius:22px;padding:32px 30px;}
.fpd-onbid .ico{width:56px;height:56px;border-radius:16px;display:flex;align-items:center;justify-content:center;margin-bottom:16px;background:rgba(91,110,225,0.16);border:1px solid rgba(91,110,225,0.45);color:#8FA0F0;}
.fpd-onbid .kick{font-family:var(--font-mono);font-size:12px;letter-spacing:.12em;color:#8FA0F0;margin-bottom:6px;}
.fpd-onbid h2{font-family:var(--font-display);font-size:26px;font-weight:700;color:#EFF2F9;margin:0 0 10px;letter-spacing:-0.01em;}
.fpd-onbid p{color:#A3ADC9;font-size:15.5px;line-height:1.65;margin:0 0 14px;}
.fpd-onbid ul{color:#BCC5DA;font-size:15px;line-height:1.7;margin:0 0 20px;padding-left:20px;}
.fpd-onbid button.go{width:100%;padding:13px;border-radius:14px;border:none;cursor:pointer;font-family:var(--font-body);font-size:16px;font-weight:700;color:#fff;display:flex;align-items:center;justify-content:center;gap:8px;background:linear-gradient(180deg,#7E6BD8,#5B6EE1);margin-bottom:10px;}
.fpd-onbid button.link{display:flex;align-items:center;gap:6px;margin:14px auto 0;background:none;border:none;cursor:pointer;color:#AEB9F5;font-size:14.5px;font-family:var(--font-body);}
.fpd-idban{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px 20px;background:rgba(91,110,225,0.10);border-bottom:1px solid rgba(91,110,225,0.32);font-family:var(--font-body);}
.fpd-idban .t{display:flex;align-items:center;gap:9px;color:#C9D1F6;font-size:15px;line-height:1.5;}
.fpd-idban .a{display:flex;align-items:center;gap:8px;}
.fpd-idban button.v{display:flex;align-items:center;gap:6px;padding:7px 13px;border-radius:12px;border:1px solid rgba(91,110,225,0.5);background:rgba(91,110,225,0.2);color:#DCE2FB;font-size:14px;font-weight:600;cursor:pointer;font-family:var(--font-body);}
.fpd-idban button.x{background:none;border:none;color:#8C96B4;cursor:pointer;padding:4px;display:flex;}
.fpd-onbid .note{padding:12px 14px;border-radius:12px;background:rgba(217,165,94,0.10);border:1px solid rgba(217,165,94,0.35);color:#F0D2A2;font-size:14.5px;line-height:1.6;margin:0 0 16px;}
@media (max-width:640px){.fpd-onbid{padding:28px 16px;} .fpd-onbid .panel{padding:24px 20px;}}
`;

function LatestNote({ latest }: { latest: Latest }) {
  const status = latest?.status;
  const reason = reviewReasonText(latest?.reviewReason);
  if (status === "declined") return <div className="note">{reason ?? "Your last check didn’t pass."}{latest?.reviewReason === "under_18" ? "" : " You can try again."}</div>;
  if (status === "abandoned" || status === "expired") return <div className="note">Your last check wasn’t finished. You can start again.</div>;
  if (status === "pending") {
    return <div className="note"><Clock size={14} style={{ verticalAlign: -2, marginRight: 6 }}/>A check is in progress. If you finished it, it updates in a few seconds.</div>;
  }
  return null;
}

const DEVICE_LINE = "On a phone it opens straight away; on a computer you can use your webcam or scan a QR code with your phone.";

export function OnboardingIdentityGate({ state, onDone, onSignOut }: { state: OnboardingIdentity; onDone: () => void; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  // The first ID check comes first; the monthly check only once an ID is on file.
  const monthly = state.satisfied && !!state.periodic?.blocked;
  const latest = monthly ? state.periodic?.latest : state.latest;
  // Finished checks update on their own, so "start again" is only a fallback.
  const pending = latest?.status === "pending";
  return (
    <div className="fpd-onbid">
      <style>{CSS}</style>
      <div className="panel">
        <div className="ico">{monthly ? <ScanFace size={26}/> : <ShieldCheck size={26}/>}</div>
        {monthly ? (
          <>
            <div className="kick">MONTHLY SECURITY CHECK</div>
            <h2>A quick selfie to keep your vault safe</h2>
            <p>
              About once a month, on a day we don’t announce, we ask for a short live selfie to make sure it’s still you. Your vault
              opens again as soon as it passes.
            </p>
            <ul>
              <li>A short live selfie, matched with the photo from your ID check. Under a minute.</li>
              <li>Done on our verification partner Didit’s secure page. {DEVICE_LINE}</li>
            </ul>
            <LatestNote latest={state.periodic?.latest ?? null}/>
          </>
        ) : (
          <>
            <div className="kick">ONE LAST STEP</div>
            <h2>We put security first on our platform</h2>
            <p>
              Thank you for choosing your plan. Before your vault opens, please verify your identity. It protects everything you
              store, and it’s how we make sure only you, and the people you trust, can ever get in. After this, we only ask for a
              quick selfie about once a month.
            </p>
            <ul>
              <li>A photo of your passport, driving licence or national ID card.</li>
              <li>A short live selfie. About 2 minutes in total.</li>
              <li>Done on our verification partner Didit’s secure page. {DEVICE_LINE}</li>
            </ul>
            <LatestNote latest={state.latest}/>
          </>
        )}
        {pending ? (
          <button className="link" onClick={() => setOpen(true)}>I didn’t finish it, start again</button>
        ) : (monthly || latest?.reviewReason !== "under_18") && (
          <button className="go" onClick={() => setOpen(true)}>
            {monthly ? <><ScanFace size={17}/> Take the selfie</> : <><ShieldCheck size={17}/> Verify my identity</>}
          </button>
        )}
        <button className="link" onClick={onSignOut}><LogOut size={14}/> Sign out and do it later</button>
      </div>
      <IdentityVerifyDialog open={open} onClose={() => { setOpen(false); onDone(); }} purpose={monthly ? "periodic" : "onboarding"}
        returnPath="/dashboard" onSatisfied={onDone}/>
    </div>
  );
}

/** The 3 days before the monthly check blocks the vault: a strip above every page. */
export function PeriodicCheckBanner({ state, onDone }: { state: OnboardingIdentity; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const p = state.periodic;
  if (!state.required || !state.satisfied || !p?.due || p.blocked || hidden) return null;
  const by = p.blockAt ? new Date(p.blockAt).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) : null;
  const pending = p.latest?.status === "pending";
  return (
    <div className="fpd-idban">
      <style>{CSS}</style>
      <div className="t">
        <ScanFace size={17} style={{ flexShrink: 0 }}/>
        <span>
          {pending
            ? "Your monthly security check is in progress. If you finished it, this updates in a few seconds."
            : <>Your monthly security check is due: a quick selfie{by ? <>. Please do it by <b>{by}</b> to keep your vault open.</> : "."}</>}
        </span>
      </div>
      <div className="a">
        <button className="v" onClick={() => setOpen(true)}><ScanFace size={14}/> {pending ? "I didn’t finish it" : "Verify now"}</button>
        <button className="x" aria-label="Hide until next time" onClick={() => setHidden(true)}><X size={16}/></button>
      </div>
      <IdentityVerifyDialog open={open} onClose={() => { setOpen(false); onDone(); }} purpose="periodic" returnPath="/dashboard"
        onSatisfied={onDone}/>
    </div>
  );
}
