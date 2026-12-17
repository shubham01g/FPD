/* First sign-in to the Partner Portal with the temporary password from the
   welcome email (client fix list 2026-12-16, item 4). The partner chooses
   their own password before the dashboard opens. POST /account/password
   checks the temporary one and clears app_metadata.must_change_password;
   the session is then refreshed so the new token no longer carries it. */
import React, { useState } from "react";
import { KeyRound, Eye, EyeOff, Loader2, LogOut } from "lucide-react";
import { toast } from "sonner";
import { FpdLogo } from "./FpdLogo";
import { changePassword } from "../services/auth";
import { supabase } from "../services/supabase";

const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };
const DISPLAY: React.CSSProperties = { fontFamily: "var(--font-display)" };
const FIELD: React.CSSProperties = { background: "#141B2E", border: "1px solid rgba(91,110,225,0.3)", color: "#FFFFFF", fontSize: 17, outline: "none" };

export function PartnerFirstPassword({ organization, onDone, onSignOut }: { organization: string; onDone: () => void; onSignOut: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!current) { setError("Enter the temporary password from your welcome email."); return; }
    if (next.length < 8) { setError("Your new password must be at least 8 characters."); return; }
    if (next !== confirm) { setError("The new passwords don't match."); return; }
    setBusy(true);
    try {
      await changePassword(current, next);
      await supabase.auth.refreshSession();
      toast.success("Password saved. Welcome to your partner dashboard.");
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the password");
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-6 py-12" style={{ background: "#070A12", fontFamily: "var(--font-body)" }}>
      <form onSubmit={submit} className="w-full max-w-md">
        <FpdLogo variant="inline" height={44} style={{ marginBottom: 6 }}/>
        <div style={{ ...MONO, color: "#5E6E8C", fontSize: 11, letterSpacing: "0.1em", marginBottom: 28 }}>PARTNER PORTAL</div>
        <div className="flex items-center gap-3 mb-2">
          <KeyRound size={22} color="#AEB9F5"/>
          <h1 style={{ ...DISPLAY, fontSize: 32, color: "#E8EDF5" }}>Choose your password</h1>
        </div>
        <p style={{ color: "#8A9AB8", fontSize: 16.5, lineHeight: 1.7, marginBottom: 22 }}>
          You signed in to {organization}'s partner dashboard with a temporary password. Replace it with one only you know.
        </p>
        {error && <div className="px-4 py-3 rounded-xl mb-4" style={{ background: "rgba(252,129,129,0.1)", border: "1px solid rgba(252,129,129,0.25)", color: "#FC8181", fontSize: 15.5 }}>{error}</div>}
        <div className="space-y-4">
          {[
            { id: "pfp-current", label: "TEMPORARY PASSWORD", value: current, set: setCurrent, auto: "current-password" },
            { id: "pfp-next", label: "NEW PASSWORD (8+ CHARACTERS)", value: next, set: setNext, auto: "new-password" },
            { id: "pfp-confirm", label: "CONFIRM NEW PASSWORD", value: confirm, set: setConfirm, auto: "new-password" },
          ].map((f) => (
            <div key={f.id}>
              <label htmlFor={f.id} style={{ ...MONO, color: "#8A9AB8", fontSize: 13, display: "block", marginBottom: 6 }}>{f.label}</label>
              <input id={f.id} type={show ? "text" : "password"} autoComplete={f.auto} value={f.value} onChange={(e) => f.set(e.target.value)}
                className="w-full px-4 py-3 rounded-xl" style={FIELD}/>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setShow((s) => !s)} className="flex items-center gap-1.5 mt-3" style={{ color: "#8A9AB8", fontSize: 14 }}>
          {show ? <EyeOff size={14}/> : <Eye size={14}/>} {show ? "Hide passwords" : "Show passwords"}
        </button>
        <button type="submit" disabled={busy} className="w-full flex items-center justify-center gap-2 py-4 rounded-xl font-bold mt-6"
          style={{ background: "linear-gradient(135deg,#5B6EE1,#4A5BCB)", color: "#F0F4FA", fontSize: 17, opacity: busy ? 0.7 : 1 }}>
          {busy && <Loader2 size={16} className="animate-spin"/>} Save password and open my dashboard
        </button>
        <button type="button" onClick={onSignOut} className="w-full flex items-center justify-center gap-2 mt-5" style={{ color: "#6B7FA8", fontSize: 14.5 }}>
          <LogOut size={14}/> Sign out
        </button>
      </form>
    </div>
  );
}
