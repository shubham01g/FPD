/* Catches a render error inside one portal page, so the member sees a short
   message with Reload, and the sidebar keeps working, instead of a blank
   white screen (client 12-19, item 10). App.tsx keys it by page, so moving
   to another page clears the error. */
import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

interface Props { children: React.ReactNode; label?: string }
interface State { error: Error | null }

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(`[${this.props.label ?? "page"}] crashed:`, error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: "64px 20px", fontFamily: "var(--font-body)" }}>
        <div style={{ maxWidth: 440, textAlign: "center", background: "#101728", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 18, padding: "30px 26px" }}>
          <AlertTriangle size={30} color="#D9A55E" style={{ marginBottom: 12 }}/>
          <div style={{ fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 700, color: "#EFF2F9", marginBottom: 8 }}>
            Something went wrong on this page
          </div>
          <p style={{ color: "#A3ADC9", fontSize: 15, lineHeight: 1.6, margin: "0 0 18px" }}>
            Your information is safe. Reload the page, or pick another page from the menu.
          </p>
          <button onClick={() => window.location.reload()}
            style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "11px 20px", borderRadius: 12, border: "none", cursor: "pointer",
              background: "linear-gradient(180deg,#7E6BD8,#5B6EE1)", color: "#fff", fontSize: 15, fontWeight: 700 }}>
            <RefreshCw size={15}/> Reload
          </button>
        </div>
      </div>
    );
  }
}
