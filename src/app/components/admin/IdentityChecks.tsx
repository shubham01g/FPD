/* Operations → ID Verification → Didit checks: every member identity check
   (routes/adminIdentity.ts). Review queue first (in review), plus all checks.
   Approve / decline needs a note and emails the member; delete erases the
   check at Didit too (with warnings first); "Ask to verify again" makes a
   member verify again without erasing anything. Super admins also get
   "Clear all", which deletes every check (IdentityDeleteDialogs.tsx). */
import React, { useMemo, useState } from "react";
import { CheckCircle, ChevronDown, ChevronRight, Clock, Eraser, Search, ShieldCheck, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { adminIdentity, type AdminIdentityRow } from "../../services/identityApi";
import { AdminApiError } from "../../services/adminApi";
import { useAdminFetch, ADMIN_LIVE_POLL_MS } from "../../hooks/useAdminFetch";
import { useAdminMe } from "../../hooks/useAdminMe";
import { ClearAllChecksDialog } from "./IdentityDeleteDialogs";

const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };
const CARD: React.CSSProperties = { background: "#101728", border: "1px solid rgba(91,110,225,0.16)", borderRadius: 16 };

const FILTERS = [
  { id: "in_review", label: "In review" },
  { id: "all", label: "All" },
  { id: "approved", label: "Approved" },
  { id: "declined", label: "Declined" },
  { id: "pending", label: "Started" },
  { id: "cleared", label: "Verify again" },
] as const;

const PURPOSE: Record<string, string> = {
  settings: "Voluntary (Settings)", emergency_recovery: "Emergency Recovery",
  contact_invite: "Contact invitation", onboarding: "New member", periodic: "Monthly face check",
};
const WORKFLOW: Record<string, string> = { kyc: "ID + face", biometric: "Face match", reuse: "ID on file" };
const REASON: Record<string, string> = {
  document_not_accepted: "Document type not accepted (refused automatically)",
  face_results_incomplete: "Didit approved, but not every face result passed",
  differs_from_id_on_file: "Name or date of birth differs from the ID already on file",
  document_used_by_another: "The same document was used by another account",
};
const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  approved: { bg: "rgba(72,187,120,0.12)", fg: "#48BB78" },
  in_review: { bg: "rgba(246,173,85,0.14)", fg: "#F6AD55" },
  declined: { bg: "rgba(252,129,129,0.12)", fg: "#FC8181" },
  pending: { bg: "rgba(110,144,201,0.14)", fg: "#9DB6E3" },
  cleared: { bg: "rgba(255,255,255,0.06)", fg: "#8A9AB8" },
  abandoned: { bg: "rgba(255,255,255,0.06)", fg: "#8A9AB8" },
  expired: { bg: "rgba(255,255,255,0.06)", fg: "#8A9AB8" },
};

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "—");

export function IdentityChecks() {
  const { can, isSuper } = useAdminMe();
  const [clearAllOpen, setClearAllOpen] = useState(false);
  const canDecide = can("verification", "edit") || can("legacy_management", "edit");
  const canDelete = can("verification", "delete") || can("legacy_management", "delete");
  const [filter, setFilter] = useState<string>("in_review");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ row: AdminIdentityRow; warnings: { code: string; message: string }[] } | null>(null);
  const [typed, setTyped] = useState("");

  const { data, loading, error, refetch } = useAdminFetch(() => adminIdentity.list({ status: filter }), [filter], ADMIN_LIVE_POLL_MS);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.rows ?? []).filter((r) => !q || [r.user_name, r.user_email, r.full_name, r.user_id, r.id].some((v) => (v ?? "").toLowerCase().includes(q)));
  }, [data, search]);

  function needNote(): boolean {
    if (note.trim().length >= 5) return true;
    toast.error("Write a short reason (5+ characters) first.");
    return false;
  }

  async function decide(r: AdminIdentityRow, decision: "approved" | "declined") {
    if (!needNote()) return;
    setBusy(true);
    try {
      const res = await adminIdentity.override(r.id, decision, note.trim());
      toast.success(`${decision === "approved" ? "Approved" : "Declined"}${res.emailed ? " — member emailed" : " (email not sent)"}${res.diditSynced ? "" : "; Didit status not updated"}`);
      setNote(""); refetch();
    } catch (e) { toast.error(e instanceof AdminApiError ? e.message : "Could not save the decision"); }
    finally { setBusy(false); }
  }

  async function remove(r: AdminIdentityRow, confirmed: boolean) {
    if (!needNote()) return;
    setBusy(true);
    try {
      await adminIdentity.remove(r.id, note.trim(), confirmed);
      toast.success("Check deleted here and at Didit");
      setConfirmDelete(null); setTyped(""); setNote(""); setOpen(null); refetch();
    } catch (e) {
      const body = e instanceof AdminApiError ? e.body as { code?: string; warnings?: { code: string; message: string }[] } | null : null;
      if (body?.code === "confirm_required") setConfirmDelete({ row: r, warnings: body.warnings ?? [] });
      else toast.error(e instanceof AdminApiError ? e.message : "Could not delete the check");
    } finally { setBusy(false); }
  }

  async function clear(r: AdminIdentityRow) {
    if (!needNote()) return;
    setBusy(true);
    try {
      const res = await adminIdentity.clear(r.user_id, note.trim());
      toast.success(`${res.clearedChecks} check${res.clearedChecks === 1 ? "" : "s"} set aside — the member must verify again`);
      setNote(""); refetch();
    } catch (e) { toast.error(e instanceof AdminApiError ? e.message : "Could not clear"); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        {FILTERS.map((f) => (
          <button key={f.id} onClick={() => setFilter(f.id)}
            style={{ fontSize: 13, fontWeight: 600, padding: "7px 13px", borderRadius: 99, cursor: "pointer",
              background: filter === f.id ? "rgba(91,110,225,0.2)" : "rgba(255,255,255,0.04)",
              border: `1px solid ${filter === f.id ? "rgba(91,110,225,0.5)" : "rgba(255,255,255,0.08)"}`, color: filter === f.id ? "#AEB9F5" : "#8A9AB8" }}>
            {f.label}{f.id === "in_review" && data ? ` (${data.counts.in_review})` : ""}
          </button>
        ))}
        <div className="flex items-center gap-2" style={{ marginLeft: "auto", padding: "7px 12px", borderRadius: 10, background: "#0F1624", border: "1px solid rgba(91,110,225,0.2)" }}>
          <Search size={13} color="#8A9AB8"/>
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email or id"
            style={{ background: "transparent", border: "none", outline: "none", color: "#E8EDF5", fontSize: 13, width: 190 }}/>
        </div>
        {isSuper && (
          <Btn onClick={() => setClearAllOpen(true)} color="#FC8181" icon={<Trash2 size={12}/>}>Clear all</Btn>
        )}
      </div>

      {error && <div style={{ color: "#FC8181", fontSize: 14 }}>{error}</div>}
      <div style={CARD}>
        {loading && !data ? (
          <div style={{ padding: 22, color: "#8A9AB8", fontSize: 14 }}>Loading…</div>
        ) : rows.length === 0 ? (
          <div style={{ padding: 22, color: "#8A9AB8", fontSize: 14 }}>{filter === "in_review" ? "Nothing waiting for review." : "No checks."}</div>
        ) : rows.map((r, i) => {
          const st = STATUS_STYLE[r.status] ?? STATUS_STYLE.cleared;
          const isOpen = open === r.id;
          return (
            <div key={r.id} style={{ borderTop: i ? "1px solid rgba(91,110,225,0.08)" : "none" }}>
              <div onClick={() => { setOpen(isOpen ? null : r.id); setNote(""); }} style={{ display: "grid", gridTemplateColumns: "2fr 1.2fr 1fr 1fr 24px", gap: 10, padding: "13px 18px", alignItems: "center", cursor: "pointer" }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "#E8EDF5" }}>{r.user_name || r.user_email || "Deleted account"}</div>
                  <div style={{ fontSize: 12, color: "#8A9AB8" }}>{r.user_email}</div>
                </div>
                <div style={{ fontSize: 13, color: "#BCC5DA" }}>{PURPOSE[r.purpose] ?? r.purpose}<div style={{ fontSize: 12, color: "#8A9AB8" }}>{WORKFLOW[r.workflow] ?? r.workflow}</div></div>
                <div><span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 6, ...MONO, background: st.bg, color: st.fg }}>{r.status.replace("_", " ").toUpperCase()}</span></div>
                <div style={{ fontSize: 12, color: "#8A9AB8" }}>{when(r.created_at)}</div>
                <div style={{ color: "#8A9AB8" }}>{isOpen ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}</div>
              </div>
              {isOpen && (
                <div style={{ padding: "4px 18px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4" style={{ fontSize: 13, color: "#E8EDF5" }}>
                    <Field k="NAME ON ID" v={r.full_name ?? "—"}/>
                    <Field k="DOCUMENT" v={[r.doc_type, r.doc_country].filter(Boolean).join(" · ") || "—"}/>
                    <Field k="DIDIT STATUS" v={r.didit_status ?? "—"}/>
                    <Field k="LIVENESS" v={r.liveness_score != null ? String(r.liveness_score) : "—"}/>
                    <Field k="FACE MATCH" v={r.face_match_score != null ? String(r.face_match_score) : "—"}/>
                    <Field k="DECIDED" v={when(r.decided_at)}/>
                    {r.review_reason && <div style={{ gridColumn: "1 / -1" }}><Field k="WHY IT NEEDS A PERSON" v={REASON[r.review_reason] ?? r.review_reason}/></div>}
                    {r.override_note && <div style={{ gridColumn: "1 / -1" }}><Field k="ADMIN NOTE" v={`${r.override_note} (${when(r.override_at)})`}/></div>}
                    {r.warnings && r.warnings.length > 0 && (
                      <div style={{ gridColumn: "1 / -1" }}><Field k="DIDIT WARNINGS" v={r.warnings.map((w) => w.description || w.risk || w.feature).filter(Boolean).join(" · ")}/></div>
                    )}
                    <div style={{ gridColumn: "1 / -1" }}><Field k="DIDIT SESSION" v={r.didit_session_id ?? "—"} mono/></div>
                  </div>
                  {(canDecide || canDelete) && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (required for any action)" maxLength={500}
                        style={{ flex: "1 1 260px", padding: "8px 11px", borderRadius: 8, background: "#0F1624", border: "1px solid rgba(91,110,225,0.3)", color: "#E8EDF5", fontSize: 13 }}/>
                      {canDecide && (r.status === "in_review" || r.status === "declined") && (
                        <Btn disabled={busy} onClick={() => decide(r, "approved")} color="#48BB78" icon={<CheckCircle size={12}/>}>Approve</Btn>
                      )}
                      {canDecide && r.status === "in_review" && (
                        <Btn disabled={busy} onClick={() => decide(r, "declined")} color="#FC8181" icon={<XCircle size={12}/>}>Decline</Btn>
                      )}
                      {canDecide && r.status === "approved" && (
                        <Btn disabled={busy} onClick={() => clear(r)} color="#D9A55E" icon={<Eraser size={12}/>}>Ask to verify again</Btn>
                      )}
                      {canDelete && (
                        <Btn disabled={busy} onClick={() => remove(r, false)} color="#FC8181" icon={<Trash2 size={12}/>}>Delete</Btn>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {confirmDelete && (
        <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(5,8,14,0.8)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ ...CARD, maxWidth: 480, width: "100%", padding: 22, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 17, fontWeight: 700, color: "#E8EDF5" }}>Delete this check for good?</div>
            {confirmDelete.warnings.map((w) => (
              <div key={w.code} style={{ fontSize: 13.5, color: "#F6AD55", lineHeight: 1.6 }}>• {w.message}</div>
            ))}
            <div style={{ fontSize: 13, color: "#8A9AB8" }}>To only make the member verify again, use "Ask to verify again" instead. Type DELETE to confirm.</div>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} style={{ padding: "8px 11px", borderRadius: 8, background: "#0F1624", border: "1px solid rgba(252,129,129,0.4)", color: "#E8EDF5", fontSize: 14 }}/>
            <div className="flex gap-2 justify-end">
              <Btn onClick={() => { setConfirmDelete(null); setTyped(""); }} color="#8A9AB8">Cancel</Btn>
              <Btn disabled={busy || typed !== "DELETE"} onClick={() => remove(confirmDelete.row, true)} color="#FC8181" icon={<Trash2 size={12}/>}>Delete</Btn>
            </div>
          </div>
        </div>
      )}
      {clearAllOpen && <ClearAllChecksDialog onClose={() => setClearAllOpen(false)} onDone={refetch}/>}
    </div>
  );
}

function Field({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: "#8A9AB8", ...MONO, marginBottom: 3 }}>{k}</div>
      <div style={{ fontSize: 13, color: "#E8EDF5", wordBreak: "break-word", ...(mono ? MONO : {}) }}>{v}</div>
    </div>
  );
}

function Btn({ children, onClick, color, icon, disabled }: { children: React.ReactNode; onClick: () => void; color: string; icon?: React.ReactNode; disabled?: boolean }) {
  return (
    <button disabled={disabled} onClick={onClick}
      style={{ fontSize: 12, fontWeight: 700, padding: "8px 12px", borderRadius: 8, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1,
        background: `${color}1f`, border: `1px solid ${color}55`, color, display: "flex", alignItems: "center", gap: 5 }}>
      {icon}{children}
    </button>
  );
}

/* The page header chip + switcher used by IDVerification.tsx. */
export function IdentityChecksIntro() {
  return (
    <div className="flex items-start gap-3" style={{ fontSize: 15, color: "var(--muted-foreground)", lineHeight: 1.6 }}>
      <ShieldCheck size={18} style={{ marginTop: 3, flexShrink: 0 }}/>
      <span>ID + face checks through Didit: new members after choosing a plan, Legacy and Guardian Contacts after accepting an invitation, voluntary checks from Settings, and the check before an Emergency Recovery window opens. Images stay at Didit; only the result is kept here. <Clock size={12} style={{ display: "inline", verticalAlign: -1 }}/> Checks in review need a decision.</span>
    </div>
  );
}
