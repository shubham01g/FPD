/* Delete one Didit check, or clear them all (routes/adminIdentity.ts).
   Used by ID Verification → Didit checks and by Master Admin → Audit Log.

   - DeleteCheckDialog: a reason first; if the server answers with warnings
     (409 confirm_required), they are shown and the admin types DELETE.
   - ClearAllChecksDialog: super admins only. A reason and the typed phrase
     DELETE ALL; it then erases batch after batch until none are left. */
import React, { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { adminIdentity, CLEAR_ALL_PHRASE } from "../../services/identityApi";
import { AdminApiError } from "../../services/adminApi";
import { useEscapeKey } from "../../hooks/useEscapeKey";

const CARD: React.CSSProperties = { background: "#101728", border: "1px solid rgba(91,110,225,0.16)", borderRadius: 16 };
const INPUT: React.CSSProperties = { padding: "8px 11px", borderRadius: 8, background: "#0F1624", border: "1px solid rgba(91,110,225,0.3)", color: "#E8EDF5", fontSize: 14 };

function Shell({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  useEscapeKey(true, onClose);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(5,8,14,0.8)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ ...CARD, maxWidth: 500, width: "100%", padding: 22, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ fontSize: 17, fontWeight: 700, color: "#E8EDF5" }}>{title}</div>
        {children}
      </div>
    </div>
  );
}

export function DialogBtn({ children, onClick, color, icon, disabled }: { children: React.ReactNode; onClick: () => void; color: string; icon?: React.ReactNode; disabled?: boolean }) {
  return (
    <button disabled={disabled} onClick={onClick}
      style={{ fontSize: 12, fontWeight: 700, padding: "8px 12px", borderRadius: 8, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1,
        background: `${color}1f`, border: `1px solid ${color}55`, color, display: "flex", alignItems: "center", gap: 5 }}>
      {icon}{children}
    </button>
  );
}

/** Delete one check, here and at Didit. `label` says whose check it is. */
export function DeleteCheckDialog({ checkId, label, onClose, onDone }: { checkId: string; label?: string; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [warnings, setWarnings] = useState<{ code: string; message: string }[] | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const noteOk = note.trim().length >= 5;

  async function run(confirmed: boolean) {
    setBusy(true);
    try {
      await adminIdentity.remove(checkId, note.trim(), confirmed);
      toast.success("Didit check deleted here and at Didit");
      onDone(); onClose();
    } catch (e) {
      const body = e instanceof AdminApiError ? e.body as { code?: string; warnings?: { code: string; message: string }[] } | null : null;
      if (body?.code === "confirm_required") setWarnings(body.warnings ?? []);
      else if (e instanceof AdminApiError && e.status === 404) { toast.error("This check was already deleted."); onDone(); onClose(); }
      else toast.error(e instanceof AdminApiError ? e.message : "Could not delete the check");
    } finally { setBusy(false); }
  }

  return (
    <Shell title="Delete this Didit check?" onClose={onClose}>
      {label && <div style={{ fontSize: 13.5, color: "#BCC5DA" }}>{label}</div>}
      <div style={{ fontSize: 13, color: "#8A9AB8", lineHeight: 1.6 }}>The check is erased at Didit and removed here. This can't be undone.</div>
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (5+ characters)" maxLength={500} style={INPUT} autoFocus/>
      {warnings && (
        <>
          {warnings.map((w) => <div key={w.code} style={{ fontSize: 13.5, color: "#F6AD55", lineHeight: 1.6 }}>• {w.message}</div>)}
          <div style={{ fontSize: 13, color: "#8A9AB8" }}>Type DELETE to confirm.</div>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type DELETE to confirm" style={{ ...INPUT, borderColor: "rgba(252,129,129,0.4)" }}/>
        </>
      )}
      <div className="flex gap-2 justify-end">
        <DialogBtn onClick={onClose} color="#8A9AB8">Cancel</DialogBtn>
        <DialogBtn disabled={busy || !noteOk || (!!warnings && typed !== "DELETE")} onClick={() => run(!!warnings)} color="#FC8181" icon={<Trash2 size={12}/>}>Delete</DialogBtn>
      </div>
    </Shell>
  );
}

/** Super admins: erase every Didit check, here and at Didit. */
export function ClearAllChecksDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const ready = note.trim().length >= 5 && typed === CLEAR_ALL_PHRASE;

  async function run() {
    setBusy(true);
    let deleted = 0, remaining = 0;
    try {
      // Up to 150 per request; keep going while a batch still makes progress.
      for (let round = 0; round < 50; round++) {
        const res = await adminIdentity.removeAll(note.trim(), typed);
        deleted += res.deleted; remaining = res.remaining;
        setProgress(`${deleted} deleted${remaining ? `, ${remaining} left…` : ""}`);
        if (!remaining || res.deleted === 0) break;
      }
      if (remaining) toast.error(`${deleted} check${deleted === 1 ? "" : "s"} deleted; ${remaining} could not be erased at Didit and were kept. Try again later.`);
      else toast.success(`All Didit checks cleared (${deleted} deleted)`);
      onDone(); onClose();
    } catch (e) {
      toast.error(e instanceof AdminApiError ? e.message : "Could not clear the checks");
      if (deleted) onDone();
    } finally { setBusy(false); }
  }

  return (
    <Shell title="Clear all Didit checks?" onClose={busy ? () => {} : onClose}>
      <div style={{ fontSize: 13.5, color: "#F6AD55", lineHeight: 1.6 }}>
        • Every member's ID and face check is erased at Didit and removed here, whatever its status.<br/>
        • Members lose their verified status and must verify again; anyone waiting on Emergency Recovery has to start a new check.<br/>
        • This can't be undone. The clear itself is recorded in the Audit Log.
      </div>
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (5+ characters)" maxLength={500} style={INPUT} autoFocus disabled={busy}/>
      <div data-i18n="confirm" style={{ fontSize: 13, color: "#8A9AB8" }}>Type <strong style={{ color: "#FC8181" }}>{CLEAR_ALL_PHRASE}</strong> to confirm.</div>
      <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={`Type ${CLEAR_ALL_PHRASE} to confirm`} disabled={busy}
        style={{ ...INPUT, borderColor: "rgba(252,129,129,0.4)" }}/>
      {progress && <div style={{ fontSize: 13, color: "#BCC5DA" }}>{progress}</div>}
      <div className="flex gap-2 justify-end">
        <DialogBtn onClick={onClose} disabled={busy} color="#8A9AB8">Cancel</DialogBtn>
        <DialogBtn disabled={busy || !ready} onClick={run} color="#FC8181" icon={<Trash2 size={12}/>}>{busy ? "Clearing…" : "Clear all"}</DialogBtn>
      </div>
    </Shell>
  );
}
