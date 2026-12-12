/* Disaster Recovery admin: the member's Didit identity check for a grant that
   waits on it. An in-review or declined check can be approved or declined
   here with a required note (POST /admin/identity/:id/override); approving
   opens the window, emails the member and mirrors the decision at Didit. */
import React, { useState } from "react";
import { CheckCircle, Clock, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import { toast } from "sonner";
import { adminIdentity } from "../../services/identityApi";
import { AdminApiError } from "../../services/adminApi";
import { useAdminMe } from "../../hooks/useAdminMe";

export interface RecoveryCheck {
  id: string;
  workflow: "kyc" | "biometric" | "reuse";
  status: string;
  review_reason: string | null;
  didit_status: string | null;
  created_at: string;
  decided_at: string | null;
  override_at: string | null;
}

const REASON: Record<string, string> = {
  document_not_accepted: "Document type not accepted (refused)",
  face_results_incomplete: "Not every face result passed",
  differs_from_id_on_file: "Name or date of birth differs from the ID on file",
  document_used_by_another: "Document already used by another account",
};

const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };

export function RecoveryCheckPanel({ check, grantedAt, onChanged }: { check: RecoveryCheck | null; grantedAt: number | null; onChanged: () => void }) {
  const { can } = useAdminMe();
  const canDecide = can("verification", "edit") || can("legacy_management", "edit");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const c = check && (!grantedAt || new Date(check.created_at).getTime() >= grantedAt) ? check : null;

  async function decide(decision: "approved" | "declined") {
    if (!c) return;
    if (note.trim().length < 5) { toast.error("Write a short reason (5+ characters) first."); return; }
    setBusy(true);
    try {
      const r = await adminIdentity.override(c.id, decision, note.trim());
      toast.success(`${decision === "approved" ? "Approved — Emergency Recovery is open" : "Declined"}${r.emailed ? ", member emailed" : " (email not sent)"}${r.diditSynced ? "" : "; Didit status not updated"}`);
      setNote("");
      onChanged();
    } catch (e) {
      toast.error(e instanceof AdminApiError ? e.message : "Could not save the decision");
    } finally {
      setBusy(false);
    }
  }

  let icon = <Clock size={15} color="#9DB6E3"/>;
  let line = "The member hasn't started their identity check yet. They were emailed to verify from Disaster Protection.";
  if (c?.status === "pending") line = "The member started the check on Didit; the result usually arrives within a minute of finishing.";
  if (c?.status === "in_review") { icon = <ShieldAlert size={15} color="#D9A55E"/>; line = `Needs review: ${REASON[c.review_reason ?? ""] ?? "Didit sent it for manual review."}`; }
  if (c?.status === "declined") { icon = <XCircle size={15} color="#FC8181"/>; line = `Declined: ${REASON[c.review_reason ?? ""] ?? "Didit declined the check."} The member can try again.`; }
  if (c?.status === "abandoned" || c?.status === "expired") line = "The member left the check unfinished. They can start it again.";
  if (c?.status === "approved") { icon = <CheckCircle size={15} color="#48BB78"/>; line = "Approved — the window should be open; refresh in a moment."; }

  return (
    <div style={{ marginTop: 14, padding: "12px 14px", background: "rgba(110,144,201,0.08)", borderRadius: 10, border: "1px solid rgba(110,144,201,0.3)", display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "#9DB6E3", ...MONO, letterSpacing: "0.06em" }}>
        <ShieldCheck size={13}/> DIDIT IDENTITY CHECK
        {c && <span style={{ color: "#8A9AB8" }}>· {c.workflow === "biometric" ? "face match" : "ID + face"} · started {new Date(c.created_at).toLocaleString()}</span>}
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, color: "#E8EDF5" }}>{icon}<span>{line}</span></div>
      {c && (c.status === "in_review" || c.status === "declined") && canDecide && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason for your decision (required)" maxLength={500}
            style={{ flex: "1 1 260px", padding: "8px 11px", borderRadius: 8, background: "#0F1624", border: "1px solid rgba(91,110,225,0.3)", color: "#E8EDF5", fontSize: 13 }}/>
          <button disabled={busy} onClick={() => decide("approved")}
            style={{ fontSize: 12, fontWeight: 700, padding: "8px 12px", borderRadius: 8, border: "none", cursor: "pointer", background: "#48BB78", color: "#0B1A10" }}>
            Approve &amp; open
          </button>
          {c.status === "in_review" && (
            <button disabled={busy} onClick={() => decide("declined")}
              style={{ fontSize: 12, fontWeight: 700, padding: "8px 12px", borderRadius: 8, cursor: "pointer", background: "rgba(252,129,129,0.12)", border: "1px solid rgba(252,129,129,0.3)", color: "#FC8181" }}>
              Decline
            </button>
          )}
        </div>
      )}
      <div style={{ fontSize: 11.5, color: "#8A9AB8" }}>Every Didit check is also listed under Operations → ID Verification → Didit checks.</div>
    </div>
  );
}
