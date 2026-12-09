/* Disaster Protection: an admin granted Emergency Recovery and it waits for
   the member's identity check (DIDIT_ENFORCE on). Shows where the check is
   and opens the verify dialog. The 48-hour window starts when it passes. */
import React, { useCallback, useEffect, useState } from "react";
import { Clock, ShieldAlert, ShieldCheck } from "lucide-react";
import { getIdentityStatus, reviewReasonText, type IdentityStatus } from "../../services/identityApi";
import { IdentityVerifyDialog } from "./IdentityVerifyDialog";

const TEXT = "#EFF2F9", MUTED = "#A3ADC9", WARN = "#D9A55E", NEG = "#D06B6B";

export function RecoveryIdentityGate({ grantedAt, onChanged }: { grantedAt: string | null; onChanged: () => void }) {
  const [status, setStatus] = useState<IdentityStatus | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    getIdentityStatus({ purpose: "emergency_recovery" }).then(setStatus).catch(() => setStatus(null));
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, 15_000);
    return () => clearInterval(id);
  }, [load]);

  // Only a check started after this grant counts (each grant needs its own).
  const latest = status?.latest && (!grantedAt || Date.parse(status.latest.createdAt) >= Date.parse(grantedAt)) ? status.latest : null;
  const st = latest?.status;
  const reason = reviewReasonText(latest?.reviewReason);

  let icon = <ShieldCheck size={26} color="#AEB9F5"/>;
  let title = "Verify your identity to open Emergency Recovery";
  let text = status?.idOnFile
    ? "A Master Admin approved your request. Confirm it's you with a quick selfie (about 30 seconds). Your 48-hour window starts as soon as the check passes."
    : "A Master Admin approved your request. Confirm it's you with a photo ID and a short selfie (about 2 minutes). Your 48-hour window starts as soon as the check passes.";
  let button = "Verify my identity";
  if (st === "in_review") {
    icon = <Clock size={26} color={WARN}/>; title = "Your identity check is being reviewed";
    text = `${reason ?? "Our team is taking a closer look."} We'll email you when it's decided; this page opens on its own once it's approved.`;
    button = "";
  } else if (st === "pending") {
    icon = <Clock size={26} color={WARN}/>; title = "Waiting for your identity check result";
    text = "If you've finished the check on Didit's page, the result arrives in a few seconds. If you didn't finish it, you can start again.";
    button = "Start the check again";
  } else if (st === "declined") {
    icon = <ShieldAlert size={26} color={NEG}/>; title = "Your identity check didn't pass";
    text = reason ?? "You can try again with a valid passport, driving licence or national ID card, or contact support.";
    button = "Try again";
  } else if (st === "abandoned" || st === "expired") {
    title = "Your identity check wasn't finished"; button = "Start the check again";
  }

  return (
    <div className="card pad" style={{ display: "flex", gap: 18, alignItems: "flex-start", border: "1px solid rgba(91,110,225,0.35)", background: "rgba(91,110,225,0.07)" }}>
      <div style={{ flexShrink: 0, marginTop: 2 }}>{icon}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontFamily: "var(--font-display)", fontSize: 20, color: TEXT, fontWeight: 600 }}>{title}</div>
        <div style={{ color: MUTED, fontSize: 15, lineHeight: 1.7 }}>{text}</div>
        {button && <div><button className="btn-primary" onClick={() => setOpen(true)}>{button}</button></div>}
      </div>
      <IdentityVerifyDialog
        open={open}
        onClose={() => { setOpen(false); load(); onChanged(); }}
        purpose="emergency_recovery"
        returnPath="/dashboard?page=disaster-recovery"
        onSatisfied={onChanged}
      />
    </div>
  );
}
