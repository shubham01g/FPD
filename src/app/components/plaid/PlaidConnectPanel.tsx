/* Optional "Connect your bank" panel at the top of Financial Records.

   Hidden entirely unless the server says bank connections are on (the
   plaidConnect flag plus Plaid's secrets, routes/plaid.ts). Members who
   don't want it keep adding accounts by hand below, exactly as before.

   On the Business tab (`business`) a newly connected bank's accounts are all
   filed there; on the other tabs the server sorts them by account type.

   Renders inside .fpd-fin, so it reuses that page's card, button and modal
   classes; the few extra rules are under .fpd-plaid. */
import React, { useCallback, useEffect, useState } from "react";
import { LegalLanguageNote } from "../../i18n/LanguageSwitcher";
import { Landmark, RefreshCw, Link2, Unlink, X, AlertTriangle, CheckCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { plaidApi, type PlaidItem, type PlaidStatus } from "../../services/plaidApi";
import { usePlaidFlow } from "./usePlaidFlow";

const CSS = `
.fpd-plaid{display:flex;flex-direction:column;gap:14px;}
.fpd-plaid .pc-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;}
.fpd-plaid .pc-title{display:flex;align-items:center;gap:10px;font-family:var(--font-display);font-size:19px;font-weight:700;color:#EFF2F9;}
.fpd-plaid .pc-sub{color:#BCC5DA;font-size:15px;line-height:1.55;margin-top:6px;max-width:640px;}
.fpd-plaid .pc-test{display:inline-flex;padding:3px 9px;border-radius:99px;background:rgba(217,165,94,0.14);color:#D9A55E;font-size:12px;font-weight:700;letter-spacing:.04em;}
.fpd-plaid .pc-item{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 16px;border-radius:16px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06);}
.fpd-plaid .pc-name{color:#EFF2F9;font-weight:600;font-size:16px;}
.fpd-plaid .pc-meta{color:#A3ADC9;font-size:13.5px;margin-top:3px;}
.fpd-plaid .pc-actions{display:flex;gap:8px;flex-wrap:wrap;}
.fpd-plaid .pc-pill{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:99px;font-size:12.5px;font-weight:700;margin-left:8px;}
.fpd-plaid .pc-ok{background:rgba(95,190,145,0.14);color:#5FBE91;}
.fpd-plaid .pc-warn{background:rgba(217,165,94,0.14);color:#D9A55E;}
.fpd-plaid .pc-bad{background:rgba(208,107,107,0.14);color:#D06B6B;}
.fpd-fin .pc-consent p{color:#BCC5DA;font-size:15px;line-height:1.6;margin:0;}
.fpd-fin .pc-consent label{display:flex;gap:10px;align-items:flex-start;color:#EFF2F9;font-size:15px;line-height:1.5;cursor:pointer;}
.fpd-fin .pc-consent input{margin-top:4px;width:18px;height:18px;flex-shrink:0;}
.fpd-fin .pc-choice{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:14px;border:1px solid rgba(255,255,255,0.08);cursor:pointer;color:#EFF2F9;font-size:15px;line-height:1.5;}
.fpd-fin .pc-choice.on{border-color:#5B6EE1;background:rgba(91,110,225,0.1);}
`;

function when(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function StatusPill({ item }: { item: PlaidItem }) {
  if (item.status === "login_required") return <span className="pc-pill pc-bad"><AlertTriangle size={12}/> Needs reconnect</span>;
  if (item.status === "expiring") return <span className="pc-pill pc-warn"><AlertTriangle size={12}/> Reconnect soon</span>;
  if (item.status === "revoked") return <span className="pc-pill pc-bad">Access revoked at the bank</span>;
  return <span className="pc-pill pc-ok"><CheckCircle size={12}/> Connected</span>;
}

export function PlaidConnectPanel({ onChanged, business = false }: { onChanged: () => void; business?: boolean }) {
  const [status, setStatus] = useState<PlaidStatus | null>(null);
  const [showConsent, setShowConsent] = useState(false);
  const [disconnecting, setDisconnecting] = useState<PlaidItem | null>(null);
  const [rowBusy, setRowBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setStatus(await plaidApi.status()); }
    catch { setStatus({ enabled: false }); } // never block the page over an optional feature
  }, []);
  useEffect(() => { void load(); }, [load]);

  const flow = usePlaidFlow({
    onDone: (r) => {
      if (r.kind === "linked") {
        toast.success(`${r.institution ?? "Your bank"} connected: ${r.added} account${r.added === 1 ? "" : "s"} added to your Financial Records.`);
      } else {
        toast.success(`Reconnected${r.added ? `, ${r.added} new account${r.added === 1 ? "" : "s"} added` : ""}.`);
      }
      void load();
      onChanged();
    },
    onError: (m) => toast.error(m),
  });

  if (!status || !status.enabled) return null;

  async function connect() {
    if (status?.enabled && !status.consented) { setShowConsent(true); return; }
    await flow.start(undefined, business);
  }

  async function refresh(item: PlaidItem) {
    setRowBusy(item.id);
    try {
      const r = await plaidApi.refresh(item.id);
      toast.success(`Balances updated for ${r.updated} account${r.updated === 1 ? "" : "s"}.`);
      await load();
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not refresh balances.");
      await load();
    } finally { setRowBusy(null); }
  }

  const items = status.items;
  return (
    <div className="card pad fpd-plaid">
      <style dangerouslySetInnerHTML={{ __html: CSS }}/>
      <div className="pc-head">
        <div>
          <div className="pc-title"><Landmark size={20}/> {business ? "Connect your business bank" : "Connect your bank"} <span style={{ color: "#A3ADC9", fontWeight: 500, fontSize: 15 }}>(optional)</span>
            {status.env === "sandbox" && <span className="pc-test">TEST MODE</span>}
          </div>
          <div className="pc-sub">
            {business
              ? "Save time: connect securely through Plaid and your business accounts are added to this tab for you. At the bank's window, choose only your business accounts. Prefer not to? Keep adding them by hand below."
              : "Save time: connect securely through Plaid and your accounts, balances and debts are filled in for you. Prefer not to? Keep adding accounts by hand below. Nothing else changes."}
          </div>
        </div>
        <button className="btn-primary" onClick={() => void connect()} disabled={flow.busy}>
          {flow.busy ? <Loader2 size={15} className="animate-spin"/> : <Link2 size={15}/>} {items.length ? "Connect another bank" : "Connect bank"}
        </button>
      </div>

      {items.map(item => {
        const canRefresh = item.status !== "login_required" && item.status !== "revoked"
          && (!item.nextRefreshAt || new Date(item.nextRefreshAt).getTime() <= Date.now());
        const needsReconnect = item.status === "login_required" || item.status === "expiring" || item.newAccountsAvailable;
        return (
          <div key={item.id} className="pc-item">
            <div>
              <div className="pc-name">{item.institutionName ?? "Bank"}<StatusPill item={item}/></div>
              <div className="pc-meta">
                {item.linkedAccounts} account{item.linkedAccounts === 1 ? "" : "s"} · Balances as of {when(item.lastRefreshedAt ?? item.connectedAt)}
                {!canRefresh && item.nextRefreshAt && item.status === "active" && <> · Next refresh {when(item.nextRefreshAt)}</>}
                {item.newAccountsAvailable && <> · New accounts available at the bank</>}
              </div>
            </div>
            <div className="pc-actions">
              {needsReconnect && (
                <button className="btn-sec" onClick={() => void flow.start(item.id)} disabled={flow.busy}><Link2 size={14}/> Reconnect</button>
              )}
              <button className="btn-sec" onClick={() => void refresh(item)} disabled={!canRefresh || rowBusy === item.id}
                title={canRefresh ? "Get today's balances from the bank" : "Balances can be refreshed once a day"}>
                {rowBusy === item.id ? <Loader2 size={14} className="animate-spin"/> : <RefreshCw size={14}/>} Refresh balances
              </button>
              <button className="btn-sec" onClick={() => setDisconnecting(item)}><Unlink size={14}/> Disconnect</button>
            </div>
          </div>
        );
      })}

      {showConsent && status.enabled && (
        <ConsentModal consent={status.consent} onClose={() => setShowConsent(false)} onAccepted={async () => {
          setShowConsent(false);
          await load();
          await flow.start(undefined, business);
        }}/>
      )}

      {disconnecting && (
        <DisconnectModal item={disconnecting} onClose={() => setDisconnecting(null)} onDone={async (deleted) => {
          setDisconnecting(null);
          toast.success(deleted ? "Disconnected and its records deleted." : "Disconnected. The accounts stay in your Financial Records as your own records.");
          await load();
          onChanged();
        }}/>
      )}

      {flow.duplicate && (
        <div className="backdrop" onMouseDown={e => { if (e.target === e.currentTarget) flow.duplicate?.cancel(); }}>
          <div className="card modal">
            <div className="modal-head"><h3>Already connected</h3><button onClick={flow.duplicate.cancel}><X size={16}/></button></div>
            <div className="modal-body"><div style={{ color: "#BCC5DA", fontSize: 15, lineHeight: 1.6 }}>{flow.duplicate.message}</div></div>
            <div className="modal-foot">
              <button className="save" onClick={() => void flow.duplicate?.confirm()}>Connect it again</button>
              <button className="btn-sec" onClick={flow.duplicate.cancel}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ConsentModal({ consent, onClose, onAccepted }: {
  consent: { version: string; title: string; paragraphs: string[]; checkbox: string; plaidPrivacyUrl: string };
  onClose: () => void;
  onAccepted: () => Promise<void>;
}) {
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  async function accept() {
    setSaving(true);
    try {
      await plaidApi.consent(consent.version);
      await onAccepted();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save your agreement.");
    } finally { setSaving(false); }
  }
  return (
    <div className="backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="card modal">
        <div className="modal-head"><h3 translate="no">{consent.title}</h3><button onClick={onClose}><X size={16}/></button></div>
        <div className="modal-body pc-consent">
          <LegalLanguageNote/>
          {consent.paragraphs.map((p, i) => <p key={i} translate="no">{p}</p>)}
          <p><a href={consent.plaidPrivacyUrl} target="_blank" rel="noopener noreferrer" style={{ color: "#AEB9F5" }}>Plaid End User Privacy Policy</a></p>
          <label><input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)}/> <span translate="no">{consent.checkbox}</span></label>
        </div>
        <div className="modal-foot">
          <button className="save" onClick={() => void accept()} disabled={!agreed || saving}>{saving ? "Saving…" : "Agree and continue"}</button>
          <button className="btn-sec" onClick={onClose}>Not now</button>
        </div>
      </div>
    </div>
  );
}

function DisconnectModal({ item, onClose, onDone }: { item: PlaidItem; onClose: () => void; onDone: (deleted: boolean) => Promise<void> }) {
  const [deleteRecords, setDeleteRecords] = useState(false);
  const [saving, setSaving] = useState(false);
  async function go() {
    setSaving(true);
    try {
      await plaidApi.disconnect(item.id, deleteRecords);
      await onDone(deleteRecords);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not disconnect.");
    } finally { setSaving(false); }
  }
  return (
    <div className="backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="card modal">
        <div className="modal-head"><h3>Disconnect {item.institutionName ?? "this bank"}?</h3><button onClick={onClose}><X size={16}/></button></div>
        <div className="modal-body">
          <div style={{ color: "#BCC5DA", fontSize: 15, lineHeight: 1.6 }}>
            Final Pass Down will end the connection with Plaid. What should happen to the {item.linkedAccounts} account{item.linkedAccounts === 1 ? "" : "s"} it added?
          </div>
          <label className={`pc-choice${!deleteRecords ? " on" : ""}`}>
            <input type="radio" checked={!deleteRecords} onChange={() => setDeleteRecords(false)}/>
            <span><b>Keep them</b> as my own records. I can edit them by hand from now on.</span>
          </label>
          <label className={`pc-choice${deleteRecords ? " on" : ""}`}>
            <input type="radio" checked={deleteRecords} onChange={() => setDeleteRecords(true)}/>
            <span><b>Delete them</b> from my Financial Records. This can't be undone.</span>
          </label>
        </div>
        <div className="modal-foot">
          <button className="save" onClick={() => void go()} disabled={saving}>{saving ? "Disconnecting…" : "Disconnect"}</button>
          <button className="btn-sec" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
