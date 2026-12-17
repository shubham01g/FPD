/* After a new member picks a plan and pays (client 12-16): "We put security
   first on our platform" — one Didit ID + selfie check before the vault
   opens. Required only while Admin → Identity Checks → "New members must
   verify their ID" is on, for members who joined after it was switched on
   (routes/identity.ts GET /onboarding). Fails open: if the check can't be
   asked about (server down, Didit not set up), the member gets their vault. */
import React, { useCallback, useEffect, useState } from "react";
import { Clock, LogOut, ShieldCheck } from "lucide-react";
import { supabase } from "../../services/supabase";
import { SERVER_BASE } from "../../services/serverBase";
import { reviewReasonText } from "../../services/identityApi";
import { IdentityVerifyDialog } from "./IdentityVerifyDialog";

export interface OnboardingIdentity {
  required: boolean;
  satisfied: boolean;
  latest: { id: string; status: string; reviewReason: string | null; createdAt: string } | null;
}

/** null while loading; { required:false } when nothing is needed or the call failed. */
export function useOnboardingIdentity(userId: string | undefined, hasPlan: boolean) {
  const [state, setState] = useState<OnboardingIdentity | null>(null);
  const load = useCallback(async () => {
    if (!userId || !hasPlan || !SERVER_BASE) { setState({ required: false, satisfied: true, latest: null }); return; }
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { setState({ required: false, satisfied: true, latest: null }); return; }
      const res = await fetch(`${SERVER_BASE}/account/identity/onboarding`, { headers: { Authorization: `Bearer ${session.access_token}` } });
      const body = await res.json().catch(() => null) as OnboardingIdentity | null;
      setState(res.ok && body && typeof body.required === "boolean" ? body : { required: false, satisfied: true, latest: null });
    } catch {
      setState({ required: false, satisfied: true, latest: null });
    }
  }, [userId, hasPlan]);
  useEffect(() => { void load(); }, [load]);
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
.fpd-onbid .note{padding:12px 14px;border-radius:12px;background:rgba(217,165,94,0.10);border:1px solid rgba(217,165,94,0.35);color:#F0D2A2;font-size:14.5px;line-height:1.6;margin:0 0 16px;}
@media (max-width:640px){.fpd-onbid{padding:28px 16px;} .fpd-onbid .panel{padding:24px 20px;}}
`;

export function OnboardingIdentityGate({ state, onDone, onSignOut }: { state: OnboardingIdentity; onDone: () => void; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const status = state.latest?.status;
  const reason = reviewReasonText(state.latest?.reviewReason);
  return (
    <div className="fpd-onbid">
      <style>{CSS}</style>
      <div className="panel">
        <div className="ico"><ShieldCheck size={26}/></div>
        <div className="kick">ONE LAST STEP</div>
        <h2>We put security first on our platform</h2>
        <p>
          Thank you for choosing your plan. Before your vault opens, please verify your identity once. It protects everything you
          store, and it’s how we make sure only you, and the people you trust, can ever get in.
        </p>
        <ul>
          <li>A photo of your passport, driving licence or national ID card.</li>
          <li>A short live selfie. About 2 minutes in total.</li>
          <li>Done on our verification partner Didit’s secure page. On a computer you can scan a QR code and use your phone.</li>
        </ul>
        {status === "declined" && <div className="note">{reason ?? "Your last check didn’t pass."} You can try again.</div>}
        {(status === "abandoned" || status === "expired") && <div className="note">Your last check wasn’t finished. You can start again.</div>}
        {status === "pending" && (
          <div className="note"><Clock size={14} style={{ verticalAlign: -2, marginRight: 6 }}/>A check is in progress. If you finished it, it updates in a few seconds.</div>
        )}
        <button className="go" onClick={() => setOpen(true)}><ShieldCheck size={17}/> Verify my identity</button>
        <button className="link" onClick={onSignOut}><LogOut size={14}/> Sign out and do it later</button>
      </div>
      <IdentityVerifyDialog open={open} onClose={() => { setOpen(false); onDone(); }} purpose="onboarding" returnPath="/dashboard"
        onSatisfied={onDone}/>
    </div>
  );
}
