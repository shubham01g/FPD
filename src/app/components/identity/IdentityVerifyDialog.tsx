/* The identity check dialog: consent, then off to Didit's hosted page.
   Didit sends the member back to /verify/return (VerifyReturn.tsx), which
   polls our server for the decision and returns them to `returnPath`.
   Used by the Settings card and Disaster Protection. */
import React, { useEffect, useState } from "react";
import { LegalLanguageNote } from "../../i18n/LanguageSwitcher";
import { CheckCircle, Loader2, ShieldCheck, X } from "lucide-react";
import {
  ACCEPTED_DOCUMENTS,
  getIdentityStatus,
  IDENTITY_CONSENT_TEXT,
  IdentityApiError,
  type IdentityPurpose,
  rememberReturn,
  startIdentityCheck,
} from "../../services/identityApi";
import { useEscapeKey } from "../../hooks/useEscapeKey";

const TEXT = "#EFF2F9", MUTED = "#A3ADC9", ACCENT = "#5B6EE1", POS = "#5FBE91", NEG = "#D06B6B";

const CSS = `
.fpd-idv{position:fixed;inset:0;z-index:1100;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(5,8,14,0.8);backdrop-filter:blur(8px);}
.fpd-idv *{box-sizing:border-box;}
.fpd-idv .box{width:100%;max-width:480px;max-height:92vh;overflow-y:auto;background:#101728;border-radius:22px;border:1px solid rgba(255,255,255,0.08);color:${TEXT};font-family:var(--font-body);}
.fpd-idv .head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:20px 22px;background:linear-gradient(135deg,#7E6BD8,${ACCENT});}
.fpd-idv .head-t{font-weight:700;font-size:16px;display:flex;align-items:center;gap:9px;}
.fpd-idv .x{background:rgba(255,255,255,0.15);border:none;color:#fff;border-radius:99px;width:30px;height:30px;display:flex;align-items:center;justify-content:center;cursor:pointer;}
.fpd-idv .body{padding:22px;display:flex;flex-direction:column;gap:14px;font-size:15px;line-height:1.6;}
.fpd-idv .muted{color:${MUTED};font-size:14px;}
.fpd-idv .consent{display:flex;gap:11px;align-items:flex-start;padding:14px;border-radius:12px;background:#0F1624;border:1px solid rgba(255,255,255,0.07);font-size:13.5px;color:#BCC5DA;line-height:1.6;cursor:pointer;}
.fpd-idv .consent input{margin-top:3px;width:17px;height:17px;flex-shrink:0;accent-color:${ACCENT};}
.fpd-idv .acts{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;}
.fpd-idv .btn{display:inline-flex;align-items:center;gap:8px;padding:12px 20px;border-radius:99px;font-size:15px;font-weight:700;border:none;cursor:pointer;font-family:var(--font-body);}
.fpd-idv .btn.pri{background:linear-gradient(180deg,#7E6BD8,${ACCENT});color:#fff;}
.fpd-idv .btn.pri:disabled{opacity:.45;cursor:not-allowed;}
.fpd-idv .btn.sec{background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);color:${MUTED};}
.fpd-idv .msg{padding:13px 15px;border-radius:12px;font-size:14px;}
.fpd-idv .msg.ok{background:rgba(95,190,145,0.1);border:1px solid rgba(95,190,145,0.3);color:${POS};}
.fpd-idv .msg.err{background:rgba(208,107,107,0.1);border:1px solid rgba(208,107,107,0.3);color:${NEG};}
.fpd-idv ul{margin:0;padding-left:20px;color:#BCC5DA;font-size:14px;}
`;

export interface IdentityVerifyDialogProps {
  open: boolean;
  onClose: () => void;
  purpose: IdentityPurpose;
  /** Same-site path Didit's return page sends the member back to. */
  returnPath: string;
  /** Called when the purpose turns out to be met already (no new check needed). */
  onSatisfied?: () => void;
}

type Step = "consent" | "starting" | "satisfied" | "error" | "blocked";

export function IdentityVerifyDialog({ open, onClose, purpose, returnPath, onSatisfied }: IdentityVerifyDialogProps) {
  const [step, setStep] = useState<Step>("consent");
  const [agreed, setAgreed] = useState(false);
  const [idOnFile, setIdOnFile] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  useEscapeKey(open && step !== "starting", onClose);

  useEffect(() => {
    if (!open) return;
    setStep("consent"); setAgreed(false); setError("");
    getIdentityStatus({ purpose }).then((s) => setIdOnFile(s.idOnFile)).catch(() => setIdOnFile(null));
  }, [open, purpose]);

  if (!open) return null;

  // Emergency Recovery and the monthly check need only a selfie when an ID is
  // on file (the server decides: lib/didit.ts chooseWorkflow).
  const faceOnly = (purpose === "emergency_recovery" || purpose === "periodic") && idOnFile === true;

  async function start() {
    setStep("starting"); setError("");
    try {
      const r = await startIdentityCheck(purpose);
      if (r.satisfied) { setStep("satisfied"); onSatisfied?.(); return; }
      rememberReturn({ path: returnPath, purpose, verificationId: r.verificationId });
      window.location.href = r.url;
    } catch (e) {
      setError(e instanceof IdentityApiError || e instanceof Error ? e.message : "Couldn't start the identity check.");
      // Already with our team, or under 18: trying again can't help.
      setStep(e instanceof IdentityApiError && (e.code === "in_review" || e.code === "under_18") ? "blocked" : "error");
    }
  }

  return (
    <div className="fpd-idv" role="dialog" aria-modal="true" aria-label="Verify your identity" onClick={(e) => { if (e.target === e.currentTarget && step !== "starting") onClose(); }}>
      <style>{CSS}</style>
      <div className="box">
        <div className="head">
          <div className="head-t"><ShieldCheck size={19}/> Verify your identity</div>
          {step !== "starting" && <button className="x" onClick={onClose} aria-label="Close"><X size={16}/></button>}
        </div>
        <div className="body">
          {step === "satisfied" ? (
            <>
              <div className="msg ok"><CheckCircle size={15} style={{ verticalAlign: -2, marginRight: 6 }}/>Your identity is already verified. Nothing else to do.</div>
              <div className="acts"><button className="btn pri" onClick={onClose}>Done</button></div>
            </>
          ) : step === "blocked" ? (
            <>
              <div>{error}</div>
              <div className="acts"><button className="btn pri" onClick={onClose}>OK</button></div>
            </>
          ) : (
            <>
              <div>
                {purpose === "emergency_recovery"
                  ? "Before Emergency Recovery opens, we need to confirm it's really you."
                  : purpose === "contact_invite"
                  ? "We put security first. Before you can accept the invitation, confirm it's really you. Please do it now: the invitation is cancelled 7 days after it was sent."
                  : purpose === "periodic"
                  ? "Your monthly security check: a quick selfie to confirm it's still you using your account."
                  : purpose === "onboarding"
                  ? "We put security first on our platform. Before you start, confirm it's really you. It only takes a couple of minutes."
                  : "Confirm your identity once, so it's on file if you ever need Emergency Recovery."}
              </div>
              <ul>
                {faceOnly
                  ? <li>A short live selfie, matched to the ID you verified before (about 30 seconds).</li>
                  : <>
                      <li>A photo of {ACCEPTED_DOCUMENTS}.</li>
                      <li>A short live selfie (about 2 minutes in total).</li>
                    </>}
                <li>You'll do it on Didit's secure page, then come straight back here. On a phone it opens straight away; on a computer you can use your webcam or scan a QR code with your phone.</li>
              </ul>
              <label className="consent">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} disabled={step === "starting"}/>
                <span><LegalLanguageNote/><span translate="no">{IDENTITY_CONSENT_TEXT}</span></span>
              </label>
              {step === "error" && <div className="msg err">{error}</div>}
              <div className="acts">
                <button className="btn sec" onClick={onClose} disabled={step === "starting"}>Cancel</button>
                <button className="btn pri" onClick={start} disabled={!agreed || step === "starting"}>
                  {step === "starting" ? <><Loader2 size={16} className="animate-spin"/> Opening Didit…</> : step === "error" ? "Try again" : "Start the check"}
                </button>
              </div>
              {!faceOnly && <div className="muted">Health insurance, tax, Social Security and firearm cards can't be used, because they don't show your photo.</div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
