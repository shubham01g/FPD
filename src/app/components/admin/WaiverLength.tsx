/* How long a fee waiver (comped plan) lasts — client 12-16. Used by Users →
   Billing (Comp a plan / Change waiver end) and Master Admin → Onboard user.
   The server turns this into the comp subscription's end date
   (lib/billing/compPeriod.ts); the plan ends by itself then. */
import React from "react";

export type WaiverDuration = "none" | "1m" | "3m" | "6m" | "12m" | "24m" | "custom";
export interface WaiverLength { duration: WaiverDuration; until: string }

export const DEFAULT_WAIVER: WaiverLength = { duration: "none", until: "" };

const OPTIONS: { id: WaiverDuration; label: string }[] = [
  { id: "1m", label: "1 month" }, { id: "3m", label: "3 months" }, { id: "6m", label: "6 months" },
  { id: "12m", label: "1 year" }, { id: "24m", label: "2 years" }, { id: "custom", label: "Until a date…" },
  { id: "none", label: "No end date" },
];

/** The end date this choice gives, for showing before saving. */
export function waiverEndLabel(w: WaiverLength): string {
  if (w.duration === "none") return "No end date: lasts until an admin ends it.";
  if (w.duration === "custom") return w.until ? `Ends ${fmt(new Date(`${w.until}T23:59:59Z`))}.` : "Choose the end date.";
  const months = Number(w.duration.replace("m", ""));
  const d = new Date(); d.setMonth(d.getMonth() + months);
  return `Ends ${fmt(d)}.`;
}
const fmt = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const tomorrow = () => { const d = new Date(Date.now() + 86_400_000); return d.toISOString().slice(0, 10); };

export function WaiverLengthPicker({ value, onChange, style }: { value: WaiverLength; onChange: (w: WaiverLength) => void; style?: React.CSSProperties }) {
  const input: React.CSSProperties = { background: "#141B2E", border: "1px solid rgba(91,167,214,0.3)", color: "#fff", fontSize: 14.5, outline: "none", borderRadius: 10, padding: "7px 10px", ...style };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label style={{ color: "#8A9AB8", fontSize: 13.5, fontWeight: 600 }}>Waiver length</label>
      <select aria-label="Waiver length" value={value.duration} onChange={e => onChange({ ...value, duration: e.target.value as WaiverDuration })} style={input}>
        {OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      {value.duration === "custom" && (
        <input type="date" aria-label="Waiver ends on" min={tomorrow()} value={value.until} onChange={e => onChange({ ...value, until: e.target.value })} style={{ ...input, colorScheme: "dark" }}/>
      )}
      <span style={{ color: "#8A9AB8", fontSize: 13.5 }}>{waiverEndLabel(value)}</span>
    </div>
  );
}

/** Request fields for the server. */
export const waiverBody = (w: WaiverLength) => ({ duration: w.duration, ...(w.duration === "custom" ? { until: w.until } : {}) });
