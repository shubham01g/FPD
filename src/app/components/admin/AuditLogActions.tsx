/**
 * Delete one audit entry, or clear the log (all, or older than 30/90 days).
 * Shared by Settings → Audit Log and Master Admin → System Audit Log.
 *
 * The server allows these to super admins only (routes/audit.ts): the log is
 * the record of what admins did. Every other role gets `canDelete = false`,
 * so the buttons are hidden instead of failing with a 403.
 */
import React from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { adminApi } from "../../services/adminApi";
import { useAdminMe } from "../../hooks/useAdminMe";
import { useConfirmDelete } from "../ConfirmDelete";

export interface AuditEntryLike { id: string; action: string; actor_email: string | null; created_at: string }
export type AuditMeta = { deleted?: { kind?: string; name?: string | null; email?: string | null } } | null | undefined;

/** "Deleted affiliate: Ava (ava@x.com)", from the metadata a delete route writes (lib/auditMeta.ts). */
export function deletedLabel(meta: AuditMeta): string | null {
  const d = meta?.deleted;
  if (!d) return null;
  const who = [d.name, d.email && d.email !== d.name ? `(${d.email})` : null].filter(Boolean).join(" ");
  return `Deleted ${d.kind ?? "record"}${who ? `: ${who}` : ""}`;
}

const CLEAR_CHOICES: { value: string; label: string; days: number | null }[] = [
  { value: "all", label: "Clear all", days: null },
  { value: "30",  label: "Clear older than 30 days", days: 30 },
  { value: "90",  label: "Clear older than 90 days", days: 90 },
];

export function useAuditDelete(onChanged: () => void, total: number) {
  const { isSuper } = useAdminMe();
  const { requestDelete, confirmDialog } = useConfirmDelete();

  function deleteEntry(e: AuditEntryLike) {
    requestDelete({
      noun: "audit entry",
      label: `${e.action}${e.actor_email ? ` by ${e.actor_email}` : ""}`,
      message: "Removing it is itself recorded in the log.",
      onConfirm: async () => {
        try {
          await adminApi.del(`/audit/${e.id}`);
          toast.success("Audit entry deleted");
          onChanged();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Could not delete this entry");
        }
      },
    });
  }

  function clear(choice: string) {
    const c = CLEAR_CHOICES.find(x => x.value === choice);
    if (!c) return;
    const before = c.days ? new Date(Date.now() - c.days * 86_400_000).toISOString() : null;
    requestDelete({
      title: c.days ? `Clear entries older than ${c.days} days?` : "Clear the entire audit log?",
      label: "",
      confirmLabel: "Clear",
      message: `${c.days ? `Every entry from before ${new Date(before!).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : "Every entry"} is permanently deleted for all admins. Export first if you need a copy. The clear itself is recorded as the first entry of the log.`,
      onConfirm: async () => {
        try {
          const { cleared } = await adminApi.del<{ cleared: number }>(before ? `/audit?before=${encodeURIComponent(before)}` : "/audit");
          toast.success(`Audit log cleared (${cleared} entr${cleared === 1 ? "y" : "ies"} removed)`);
          onChanged();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Could not clear the audit log");
        }
      },
    });
  }

  /* A select styled as a button: picking an option asks to confirm. */
  const clearMenu = isSuper ? (
    <label className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold flex-shrink-0"
      style={{ background: "rgba(252,129,129,0.08)", color: "#FC8181", border: "1px solid rgba(252,129,129,0.2)",
        cursor: total === 0 ? "not-allowed" : "pointer", opacity: total === 0 ? 0.5 : 1 }}>
      <Trash2 size={12}/>
      <select value="" disabled={total === 0} aria-label="Clear the audit log"
        onChange={ev => { clear(ev.target.value); ev.currentTarget.value = ""; }}
        style={{ background: "transparent", color: "#FC8181", border: "none", outline: "none", fontSize: 12, fontWeight: 600,
          cursor: "inherit", appearance: "none", paddingRight: 4 }}>
        <option value="" disabled hidden>Clear…</option>
        {CLEAR_CHOICES.map(c => <option key={c.value} value={c.value} style={{ color: "#141B2D" }}>{c.label}</option>)}
      </select>
    </label>
  ) : null;

  /* A labelled button, not a bare icon: the client couldn't find the icon
     at the far end of a wide table (12-16). */
  const deleteButton = (e: AuditEntryLike) => isSuper ? (
    <button onClick={() => deleteEntry(e)} title="Delete this event" aria-label="Delete this audit event"
      className="flex items-center gap-1 rounded-lg font-semibold"
      style={{ color: "#FC8181", background: "rgba(252,129,129,0.08)", border: "1px solid rgba(252,129,129,0.25)",
        cursor: "pointer", padding: "4px 10px", fontSize: 12.5, flexShrink: 0, whiteSpace: "nowrap" }}>
      <Trash2 size={12}/> Delete
    </button>
  ) : null;

  return { canDelete: isSuper, clearMenu, deleteButton, confirmDialog };
}
