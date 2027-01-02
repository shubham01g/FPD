import React, { useState, useEffect, useCallback } from "react";
import { Shield, TrendingUp, Briefcase, DollarSign, Receipt, Plus, Edit2, User, X, FileText, CheckCircle, Trash2, CreditCard, Landmark, Lock } from "lucide-react";
import { PlaidConnectPanel } from "./plaid/PlaidConnectPanel";
import { useConfirmDelete } from "./ConfirmDelete";
import { toast } from "sonner";
import { tables } from "../services/supabase";
import { useAuth } from "../context/AuthContext";
import { AttachDocumentField, attachmentDisplayName } from "./AttachDocumentField";
import { openStoredFile } from "../services/storedFiles";
import { DEDUCTIBLE_YEAR_KEY } from "./ReceiptsExpenses";
import heroFinancialPhoto from "../../imports/financialrecords_hero_photo.webp";

/* ── Royal Vault Blue palette (matched to the redesigned dashboard, calendar, AI assistant, file cabinet, legacy vault, folders, final wishes & wills) ── */
const TEXT    = "#EFF2F9";
const SOFT    = "#BCC5DA";
const MUTED   = "#A3ADC9";
const FAINT   = "#929CBC";
const ACCENT  = "#5B6EE1";
const ACCENT2 = "#5BA7D6";
const POS     = "#5FBE91";
const WARN    = "#D9A55E";
const NEG     = "#D06B6B";

type Tab = "insurance" | "personal" | "portfolios" | "retirement" | "debts" | "taxes" | "business";













const tabConfig = [
  { id: "insurance" as Tab, label: "Insurance", icon: <Shield size={14} /> },
  { id: "personal" as Tab, label: "Personal", icon: <User size={14} /> },
  { id: "portfolios" as Tab, label: "Investments", icon: <TrendingUp size={14} /> },
  { id: "retirement" as Tab, label: "Retirement", icon: <DollarSign size={14} /> },
  { id: "debts" as Tab, label: "Debts & Loans", icon: <CreditCard size={14} /> },
  { id: "business" as Tab, label: "Business", icon: <Briefcase size={14} /> },
  { id: "taxes" as Tab, label: "Tax Records", icon: <Receipt size={14} /> },
];

/* Whisper-fine matte grain (data-URI so nothing loads over the network). */
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

/* All styling scoped under .fpd-fin so nothing else in the app is affected. */
const FIN_CSS = `
.fpd-fin{position:relative;min-height:100%;background:radial-gradient(1200px 460px at 60% -140px,rgba(91,110,225,0.10),transparent 70%);}
.fpd-fin *{box-sizing:border-box;}
.fpd-fin-grain{position:absolute;inset:0;z-index:0;pointer-events:none;opacity:.03;mix-blend-mode:overlay;background-image:${GRAIN};}
.fpd-fin .wrap{max-width:1240px;margin:0 auto;padding:24px 30px 42px;display:flex;flex-direction:column;gap:18px;position:relative;z-index:1;}

/* photo hero banner — same full-bleed treatment as the Dashboard's hero,
   tinted toward the brand palette via background-blend-mode so it reads as
   one system rather than a flat stock photo. Hover zooms the art only. */
.fpd-fin .hbanner{position:relative;overflow:hidden;border-radius:22px;min-height:220px;display:flex;align-items:stretch;background:#0A0F1A;border:1px solid rgba(255,255,255,0.06);isolation:isolate;flex-shrink:0;}
.fpd-fin .hbanner .art{position:absolute;inset:-6%;z-index:0;transition:transform .7s cubic-bezier(.16,1,.3,1);transform:scale(1);pointer-events:none;background-size:cover;background-position:center;background-blend-mode:color;}
.fpd-fin .hbanner:hover .art{transform:scale(1.08);}
.fpd-fin .hbanner .scrim{position:absolute;inset:0;z-index:1;background:linear-gradient(100deg,#070A12 0%,rgba(7,10,18,0.94) 32%,rgba(7,10,18,0.58) 60%,rgba(7,10,18,0.18) 100%);pointer-events:none;}
.fpd-fin .hbanner .hcontent{position:relative;z-index:2;padding:30px 34px;display:flex;flex-direction:column;justify-content:center;max-width:480px;}
.fpd-fin .hbanner .heyebrow{display:inline-flex;align-items:center;gap:8px;align-self:flex-start;padding:6px 13px;border-radius:99px;background:rgba(91,110,225,0.14);border:1px solid rgba(91,110,225,0.36);color:#AEB9F5;font-size:12.5px;font-weight:700;letter-spacing:0.13em;text-transform:uppercase;margin-bottom:14px;font-family:var(--font-mono);}
.fpd-fin .hbanner h1{font-family:var(--font-display);font-size:36.5px;font-weight:700;line-height:1.14;letter-spacing:-0.02em;margin:0 0 10px;color:${TEXT};}
.fpd-fin .hbanner h1 .accent{background:linear-gradient(90deg,${ACCENT2},${ACCENT});-webkit-background-clip:text;background-clip:text;color:transparent;}
.fpd-fin .hbanner p{color:${SOFT};font-size:17px;line-height:1.6;max-width:400px;margin:0 0 20px;}
.fpd-fin .hbanner .hactions{display:flex;gap:10px;flex-wrap:wrap;}
.fpd-fin .hbanner .hbtn{display:inline-flex;align-items:center;gap:8px;padding:11px 18px;border-radius:99px;font-size:15.5px;font-weight:700;cursor:pointer;font-family:var(--font-body);border:none;transition:transform .18s,filter .18s;}
.fpd-fin .hbanner .hbtn:hover{transform:translateY(-1px);}
.fpd-fin .hbanner .hbtn.primary{background:linear-gradient(180deg,#7E6BD8,${ACCENT});color:#fff;box-shadow:0 14px 30px -12px rgba(91,110,225,0.75),inset 0 1px 0 rgba(255,255,255,0.18);}
.fpd-fin .hbanner .hbtn.ghost{background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.16);color:#fff;}
.fpd-fin .hbanner .hbtn.ghost:hover{background:rgba(255,255,255,0.1);}
@media (max-width:640px){.fpd-fin .hbanner{min-height:auto;} .fpd-fin .hbanner .hcontent{padding:24px 22px;max-width:none;} .fpd-fin .hbanner h1{font-size:29px;}}

.fpd-fin .card{background:#101728;border:1px solid rgba(255,255,255,0.06);border-radius:22px;}
.fpd-fin .card.pad{padding:28px;}
.fpd-fin .eyebrow{font-size:12.5px;font-weight:600;color:${MUTED};display:flex;align-items:center;gap:7px;}

/* header */
.fpd-fin .pg-head{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap;}
.fpd-fin .pg-h1{font-size:30px;color:${TEXT};font-weight:600;margin:9px 0 5px;letter-spacing:-0.02em;font-family:var(--font-display);}
.fpd-fin .pg-sub{color:${MUTED};font-size:16px;max-width:660px;line-height:1.6;}
.fpd-fin .btn-primary{display:inline-flex;align-items:center;gap:8px;padding:10px 17px;border-radius:99px;background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;font-size:15.5px;font-weight:600;box-shadow:0 8px 20px -8px rgba(91,110,225,0.7),inset 0 1px 0 rgba(255,255,255,0.035);transition:filter .18s,transform .18s;border:none;cursor:pointer;font-family:var(--font-body);flex-shrink:0;}
.fpd-fin .btn-primary:hover{filter:brightness(1.08);transform:translateY(-1px);}
.fpd-fin .btn-sec{display:inline-flex;align-items:center;gap:7px;padding:9px 15px;border-radius:99px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);color:${MUTED};font-size:15.5px;font-weight:600;cursor:pointer;font-family:var(--font-body);}
.fpd-fin .btn-sec:disabled{opacity:0.45;cursor:not-allowed;}

/* segmented tabs */
.fpd-fin .seg{display:flex;gap:3px;padding:3px;border-radius:16px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);width:fit-content;flex-wrap:wrap;}
.fpd-fin .seg button{display:inline-flex;align-items:center;gap:7px;padding:9px 15px;border-radius:99px;font-size:15.5px;font-weight:600;color:${MUTED};background:none;border:none;cursor:pointer;font-family:var(--font-body);transition:color .18s,background .18s;}
.fpd-fin .seg button.on{background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;box-shadow:0 6px 16px -8px rgba(91,110,225,0.8);}

.fpd-fin .toolbar{display:flex;align-items:center;justify-content:flex-end;}

/* KPI ledger */
.fpd-fin .kpi-stack{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;}
.fpd-fin .kpi-mini{display:flex;align-items:flex-start;gap:14px;padding:20px 18px;border-radius:18px;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.06);transition:background .15s,border-color .15s,transform .15s;}
.fpd-fin .kpi-mini:hover{background:#101728;border-color:rgba(255,255,255,0.13);transform:translateY(-1px);}
.fpd-fin .kpi-mini-ico{width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;flex-shrink:0;box-shadow:inset 0 1px 0 rgba(255,255,255,0.08);}
.fpd-fin .kpi-mini-txt{flex:1;min-width:0;}
.fpd-fin .kpi-mini-val{font-family:var(--font-display);font-size:27.5px;font-weight:700;color:${TEXT};line-height:1.15;letter-spacing:-0.01em;font-variant-numeric:tabular-nums;}
.fpd-fin .kpi-mini-lbl{font-size:14.5px;color:${MUTED};margin-top:4px;}
.fpd-fin .kpi-mini-sub{font-size:14px;color:${MUTED};margin-top:5px;display:flex;align-items:center;gap:6px;}
.fpd-fin .kpi-mini-sub .dt{width:5px;height:5px;border-radius:50%;flex-shrink:0;}
@media (max-width:640px){.fpd-fin .kpi-stack{grid-template-columns:1fr 1fr;}}
@media (max-width:430px){.fpd-fin .kpi-stack{grid-template-columns:1fr;}}

/* record cards */
.fpd-fin .rlist{display:flex;flex-direction:column;gap:14px;}
.fpd-fin .rtop{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:16px;}
/* Phones: the balance and buttons drop below a long account name instead of running off the card. */
@media (max-width:640px){.fpd-fin .rtop{flex-wrap:wrap;} .fpd-fin .rtop > div{min-width:0;} .fpd-fin .rtag{white-space:normal;}}
.fpd-fin .rico{width:44px;height:44px;border-radius:16px;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:rgba(91,110,225,0.10);border:1px solid rgba(91,110,225,0.24);color:#FFFFFF;}
.fpd-fin .rtitle{font-family:var(--font-display);font-size:20px;color:${TEXT};font-weight:600;margin-bottom:3px;letter-spacing:-0.01em;display:flex;align-items:center;gap:9px;}
.fpd-fin .rsub{color:${MUTED};font-size:15.5px;}
.fpd-fin .rbadge{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:99px;font-family:var(--font-mono);font-size:12.5px;font-weight:700;letter-spacing:0.04em;background:rgba(95,190,145,0.14);color:#D99A6B;flex-shrink:0;}
.fpd-fin .rtag{display:inline-block;padding:3px 9px;border-radius:6px;font-family:var(--font-mono);font-size:12.5px;letter-spacing:0.04em;background:rgba(91,110,225,0.12);color:#6FAE8B;margin-bottom:6px;}
.fpd-fin .rgrid{display:grid;grid-template-columns:repeat(3,1fr);border-radius:16px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);overflow:hidden;}
.fpd-fin .rgrid.c2{grid-template-columns:1fr 1fr;}
.fpd-fin .rgrid:not(.c2) .tile:nth-child(3n+2),.fpd-fin .rgrid:not(.c2) .tile:nth-child(3n){border-left:1px solid rgba(255,255,255,0.08);}
.fpd-fin .rgrid:not(.c2) .tile:nth-child(n+4){border-top:1px solid rgba(255,255,255,0.08);}
.fpd-fin .rgrid.c2 .tile:nth-child(2n){border-left:1px solid rgba(255,255,255,0.08);}
.fpd-fin .rgrid.c2 .tile:nth-child(n+3){border-top:1px solid rgba(255,255,255,0.08);}
.fpd-fin .tile{padding:12px 14px;position:relative;transition:background .18s ease;}
.fpd-fin .tile:hover{background:rgba(126,107,216,0.08);}
.fpd-fin .tile .tk{font-size:12px;font-weight:600;color:${MUTED};margin-bottom:5px;}
.fpd-fin .tile .tv{color:${TEXT};font-size:16px;line-height:1.5;transition:color .18s ease;}
.fpd-fin .tile:hover .tv{color:#C9BFF0;}
.fpd-fin .bigval{font-family:var(--font-display);font-size:25px;font-weight:700;flex-shrink:0;}
.fpd-fin .redit{background:none;border:none;color:${MUTED};cursor:pointer;padding:6px;display:flex;flex-shrink:0;transition:color .16s;}
.fpd-fin .redit:hover{color:#6FAE8B;}
.fpd-fin .docpill{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;font-size:15px;background:rgba(95,190,145,0.08);color:#D99A6B;border:1px solid rgba(95,190,145,0.22);margin-top:14px;}
.fpd-fin .notewarn{margin-top:14px;padding:12px 14px;border-radius:16px;background:rgba(217,165,94,0.08);border:1px solid rgba(217,165,94,0.22);color:${WARN};font-size:16px;line-height:1.6;}
@media (max-width:900px){
.fpd-fin .rgrid,.fpd-fin .rgrid.c2{grid-template-columns:1fr;}
.fpd-fin .rgrid:not(.c2) .tile:nth-child(3n+2),.fpd-fin .rgrid:not(.c2) .tile:nth-child(3n){border-left:none;}
.fpd-fin .rgrid.c2 .tile:nth-child(2n){border-left:none;}
.fpd-fin .rgrid:not(.c2) .tile:nth-child(n+2),.fpd-fin .rgrid.c2 .tile:nth-child(n+2){border-top:1px solid rgba(255,255,255,0.08);}
}

/* modal */
.fpd-fin .backdrop{position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(5,8,14,0.75);backdrop-filter:blur(8px);}
.fpd-fin .modal{width:100%;max-width:520px;max-height:90vh;overflow-y:auto;}
.fpd-fin .modal-head{display:flex;align-items:center;justify-content:space-between;padding:18px 22px;border-bottom:1px solid rgba(255,255,255,0.08);}
.fpd-fin .modal-head h3{font-family:var(--font-display);font-size:20px;color:${TEXT};font-weight:600;}
.fpd-fin .modal-head button{background:none;border:none;color:${MUTED};cursor:pointer;display:flex;}
.fpd-fin .modal-body{padding:22px;display:flex;flex-direction:column;gap:14px;}
.fpd-fin .field label{display:block;margin-bottom:6px;font-size:12px;font-weight:600;color:${MUTED};}
.fpd-fin .field input,.fpd-fin .field select,.fpd-fin .field textarea{width:100%;padding:11px 13px;border-radius:18px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);color:${TEXT};font-size:16px;outline:none;font-family:var(--font-body);transition:border-color .18s,box-shadow .18s;}
.fpd-fin .field input::placeholder,.fpd-fin .field textarea::placeholder{color:${FAINT};}
.fpd-fin .field input:focus,.fpd-fin .field select:focus,.fpd-fin .field textarea:focus{border-color:rgba(91,110,225,0.5);box-shadow:0 0 0 3px rgba(91,110,225,0.12);}
.fpd-fin .fgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;}
.fpd-fin .fgrid > *{grid-column:1/-1;min-width:0;}
.fpd-fin .fgrid > .third{grid-column:auto;}
.fpd-fin .fhead{font-size:12.5px;font-weight:700;color:${SOFT};letter-spacing:0.08em;text-transform:uppercase;padding-top:14px;border-top:1px solid rgba(255,255,255,0.08);}
@media (max-width:430px){.fpd-fin .fgrid > .third{grid-column:1/-1;}}
.fpd-fin .dedrow{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid rgba(255,255,255,0.06);flex-wrap:wrap;}
.fpd-fin .linkbtn{background:none;border:none;padding:0;color:#AEB9F5;font-weight:600;font-size:15px;cursor:pointer;font-family:var(--font-body);display:inline-flex;align-items:center;gap:5px;}
.fpd-fin .linkbtn:hover{color:#fff;}
.fpd-fin .upload-row{display:flex;gap:8px;}
.fpd-fin .upload-btn{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;padding:13px;border-radius:16px;border:1px dashed rgba(91,110,225,0.32);background:rgba(91,110,225,0.04);color:#6FAE8B;font-size:16px;cursor:pointer;font-family:var(--font-body);}
.fpd-fin .upload-ok{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-radius:16px;background:rgba(95,190,145,0.08);border:1px solid rgba(95,190,145,0.25);}
.fpd-fin .upload-ok button{background:none;border:none;color:${NEG};cursor:pointer;display:flex;}
.fpd-fin .upload-hint{color:${MUTED};font-size:14px;line-height:1.5;margin-top:6px;}
.fpd-fin .modal-foot{display:flex;align-items:center;gap:10px;padding:16px 22px;border-top:1px solid rgba(255,255,255,0.08);}
.fpd-fin .modal-foot .save{flex:1;padding:12px;border-radius:18px;font-size:16px;font-weight:700;border:none;cursor:pointer;background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;font-family:var(--font-body);transition:filter .18s;}
.fpd-fin .modal-foot .save:hover{filter:brightness(1.08);}
`;

type FieldDef = { label: string; key: string; placeholder?: string; type?: string; heading?: string; third?: boolean };

/* Accounts linked through Plaid (source = plaid): the bank supplies these
   fields, so they are read-only in the edit form (the database trigger
   guard_plaid_managed_columns enforces it too). Name, beneficiary, notes and
   contact stay editable. */
const PLAID_LOCKED = new Set(["balance", "value", "bank", "institution", "lender", "accountNum"]);
const isLinked = (r: Record<string, any> | undefined) => r?._source === "plaid";

function LinkedBadge({ r }: { r: Record<string, any> }) {
  if (!isLinked(r)) return null;
  const asOf = r._asOf ? new Date(r._asOf).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : null;
  return (
    <span className="rtag" style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 6 }}>
      <Landmark size={11} /> Linked via Plaid{asOf ? ` · balance as of ${asOf}` : ""}
    </span>
  );
}

/* Contact person + mailing address, shared by every tab except Insurance
   (which has its own Agent). Lives in `details` JSONB like the rest. */
const contactFields: FieldDef[] = [
  { label: "Contact Person", key: "contactName", placeholder: "e.g. branch manager, advisor, HR rep", heading: "Contact" },
  { label: "Phone", key: "contactPhone", type: "tel", placeholder: "(555) 555-1234" },
  { label: "Email", key: "contactEmail", type: "email" },
  { label: "Address", key: "address" },
  { label: "City", key: "city", third: true },
  { label: "State", key: "state", third: true },
  { label: "ZIP", key: "zip", third: true },
];
const pickContact = (f: Record<string, string>) =>
  Object.fromEntries(contactFields.map(c => [c.key, f[c.key] || ""]));

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

/* One tile row for the contact block; renders nothing on records saved before it existed. */
function ContactTiles({ r }: { r: Record<string, any> }) {
  const cityLine = [r.city, [r.state, r.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const address = [r.address, cityLine].filter(Boolean).join(", ");
  const tiles = [
    { k: "Contact Person", v: r.contactName },
    { k: "Phone", v: r.contactPhone && <a href={`tel:${r.contactPhone}`} style={{ color: "inherit" }}>{r.contactPhone}</a> },
    { k: "Email", v: r.contactEmail && <a href={`mailto:${r.contactEmail}`} style={{ color: "inherit" }}>{r.contactEmail}</a> },
    { k: "Address", v: address },
  ].filter(t => t.v);
  if (!tiles.length) return null;
  return (
    <div className="rgrid" style={{ marginTop: 12 }}>
      {tiles.map(t => <div key={t.k} className="tile"><div className="tk">{t.k}</div><div className="tv">{t.v}</div></div>)}
    </div>
  );
}

function AddModal({ title, submitLabel, fields, initial, initialDoc, folder = "financial", locked, onClose, onAdd }: {
  title: string;
  /** Field keys shown read-only (values the bank supplied through Plaid). */
  locked?: Set<string>;
  submitLabel?: string;
  fields: FieldDef[];
  initial?: Record<string, string>;
  initialDoc?: string | null;
  /** File Cabinet folder the attachment is filed in */
  folder?: string;
  onClose: () => void;
  /** Resolves true once the row is saved; the parent closes the modal then. */
  onAdd: (form: Record<string, string>, attachedDoc: string | null) => Promise<boolean>;
}) {
  const [form, setForm] = useState<Record<string, string>>(initial ?? Object.fromEntries(fields.map(f => [f.key, ""])));
  const [attachedDoc, setAttachedDoc] = useState<string | null>(initialDoc ?? null);
  const [saving, setSaving] = useState(false);
  async function submit() {
    if (saving) return;
    setSaving(true);
    try { await onAdd(form, attachedDoc); } finally { setSaving(false); }
  }

  return (
    <div className="backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="card modal">
        <div className="modal-head">
          <h3>{title}</h3>
          <button onClick={onClose}><X size={16} /></button>
        </div>
        <div className="modal-body">
          <div className="fgrid">
          {fields.map(f => (
            <React.Fragment key={f.key}>
              {f.heading && <div className="fhead">{f.heading}</div>}
              <div className={`field${f.third ? " third" : ""}`}>
                <label>{f.label}{locked?.has(f.key) && <span title="From your bank through Plaid" style={{ marginLeft: 6, opacity: 0.7 }}><Lock size={11} /></span>}</label>
                <input type={f.type || "text"} value={form[f.key] ?? ""} readOnly={locked?.has(f.key)} style={locked?.has(f.key) ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
                  onChange={e => { if (!locked?.has(f.key)) setForm(p => ({ ...p, [f.key]: e.target.value })); }} placeholder={f.placeholder || ""} />
              </div>
            </React.Fragment>
          ))}
          </div>

          <div className="field">
            <AttachDocumentField value={attachedDoc} onChange={setAttachedDoc} folder={folder} sectionLabel="Financial Records"
              label="Attach Document (optional — policy, statement, deed)"/>
          </div>
        </div>
        <div className="modal-foot">
          <button className="save" onClick={() => void submit()} disabled={saving}>{saving ? "Saving…" : submitLabel ?? `Add Record${attachedDoc ? " + Document" : ""}`}</button>
          <button className="btn-sec" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/* Generic upsert: replaces `original` in-place when editing, otherwise appends.
   Insurance has its own sidebar page (Life Records → Insurance Policies), so the
   same component renders twice: `insuranceOnly` shows just the insurance
   section, and the Financial Records page drops its Insurance tab. Both read
   the one `financial_records` table, so existing policies carry over. */
export function FinancialRecords({ insuranceOnly = false, onNavigate }: { insuranceOnly?: boolean; onNavigate?: (page: string) => void } = {}) {
  const [tab, setTab] = useState<Tab>(insuranceOnly ? "insurance" : "personal");
  const [showAdd, setShowAdd] = useState<Tab | null>(null);
  const [editingItem, setEditingItem] = useState<{ tab: Tab; original: any } | null>(null);
  const { authUser } = useAuth();
  const [policies, setPolicies]       = useState<any[]>([]);
  const [personalList, setPersonalList] = useState<any[]>([]);
  const [investments, setInvestments] = useState<any[]>([]);
  const [retirement, setRetirement]   = useState<any[]>([]);
  const [debts, setDebts]             = useState<any[]>([]);
  const [taxList, setTaxList]         = useState<any[]>([]);
  const [bizList, setBizList]         = useState<any[]>([]);
  // Receipts marked tax-deductible, totalled per tax year for the Taxes tab.
  const [deductibleByYear, setDeductibleByYear] = useState<Record<string, { total: number; count: number }>>({});

  /* Rows come from `financial_records`. The six tabs collect genuinely
     different fields, so each record's own shape is kept in the table's
     `details` JSONB and the common ones are mirrored into real columns so
     they stay queryable. `section` is the tab. */
  const reload = useCallback(async () => {
    if (!authUser) return;
    const { data, error } = await tables.financialRecords.list(authUser.id);
    if (error) { toast.error(`Could not load financial records: ${error.message}`); return; }
    const bySection: Record<string, any[]> = { insurance: [], personal: [], portfolios: [], retirement: [], debts: [], taxes: [], business: [] };
    for (const r of data ?? []) {
      const details = (r.details ?? {}) as Record<string, unknown>;
      const docs = (r.document_urls as string[] | null) ?? [];
      // _source/_asOf are display-only (Plaid badge, locked fields); persist() never writes them.
      (bySection[String(r.section)] ??= []).push({ ...details, id: String(r.id), attachedDoc: docs[0] ?? null, documents: docs, _source: r.source ?? "manual", _asOf: r.balance_as_of ?? null });
    }
    setPolicies(bySection.insurance);
    setPersonalList(bySection.personal);
    setInvestments(bySection.portfolios);
    setRetirement(bySection.retirement);
    setDebts(bySection.debts);
    setTaxList(bySection.taxes);
    setBizList(bySection.business);

    if (insuranceOnly) return;
    const { data: receipts, error: receiptsErr } = await tables.receipts.list(authUser.id);
    if (receiptsErr) toast.error("Couldn't load your receipts, so the tax-deductible totals may be missing.");
    const byYear: Record<string, { total: number; count: number }> = {};
    for (const r of receipts ?? []) {
      if (!r.tax_deductible || r.tax_year == null) continue;
      const y = (byYear[String(r.tax_year)] ??= { total: 0, count: 0 });
      y.total += Number(r.amount ?? 0);
      y.count += 1;
    }
    setDeductibleByYear(byYear);
  }, [authUser, insuranceOnly]);

  const openDeductible = (year?: string) => {
    if (year) { try { sessionStorage.setItem(DEDUCTIBLE_YEAR_KEY, year); } catch { /* storage blocked: Receipts opens on its directory */ } }
    onNavigate?.("receipts-expenses");
  };
  const deductibleSummary = (year: string) => {
    const d = deductibleByYear[year];
    if (!d) return "None marked";
    return <>{usd(d.total)} · {d.count} receipt{d.count === 1 ? "" : "s"}{onNavigate && <> · <button className="linkbtn" onClick={() => openDeductible(year)}>View</button></>}</>;
  };

  useEffect(() => { void reload(); }, [reload]);

  const persist = async (section: Tab, original: any | undefined, record: any, successMsg: string): Promise<boolean> => {
    if (!authUser) return false;
    const { id: _dbId, attachedDoc, ...details } = record;
    const row = {
      section,
      // title is NOT NULL; each tab has a different "primary" field.
      title: String((section === "business" ? record.businessName || record.accountName || record.type : section === "debts" ? record.accountName || record.type : record.type || record.accountName) || record.institution || record.year || record.businessName || "Untitled"),
      institution: record.carrier || record.bank || record.institution || record.lender || null,
      account_type: record.accountType || record.type || null,
      account_number_masked: record.accountNum || null,
      amount: record.coverage || record.balance || record.value || record.revenue || record.refund || null,
      beneficiary: record.beneficiary || null,
      contact: record.agent || record.accountant || record.contact || record.contactName || null,
      status: record.status || "active",
      notes: record.notes || null,
      details,
      // The form edits the first document; any others on the row are kept.
      document_urls: [
        ...(attachedDoc ? [attachedDoc] : []),
        ...((original?.documents as string[] | undefined) ?? []).slice(1).filter(d => d !== attachedDoc),
      ],
    };
    const { error } = original?.id
      ? await tables.financialRecords.update(String(original.id), row)
      : await tables.financialRecords.add(authUser.id, row);
    if (error) { toast.error(`Could not save: ${error.message}`); return false; }
    await reload();
    toast.success(successMsg);
    return true;
  };
  const contentRef = React.useRef<HTMLDivElement>(null);

  /* There was no way to delete a financial record or policy except SQL. */
  const { requestDelete, confirmDialog } = useConfirmDelete();
  function askDelete(item: any) {
    if (!item?.id) return;
    requestDelete({
      label: String(item.title ?? item.name ?? item.carrier ?? item.institution ?? "this record"),
      noun: "record",
      onConfirm: async () => {
        const { error } = await tables.financialRecords.remove(String(item.id));
        if (error) { toast.error(`Could not delete: ${error.message}`); return; }
        await reload();
        toast.success("Deleted");
      },
    });
  }

  function openEdit(t: Tab, item: any) {
    setEditingItem({ tab: t, original: item });
    setShowAdd(t);
  }
  function closeModal() {
    setShowAdd(null);
    setEditingItem(null);
  }

  const insuranceFields: FieldDef[] = [{ label: "Type", key: "type", placeholder: "e.g. Life Insurance" }, { label: "Carrier", key: "carrier", placeholder: "e.g. MetLife" }, { label: "Policy Number", key: "policyNum" }, { label: "Coverage Amount", key: "coverage", placeholder: "e.g. $500,000" }, { label: "Premium", key: "premium", placeholder: "e.g. $182/month" }, { label: "Beneficiary", key: "beneficiary" }, { label: "Agent", key: "agent" }, { label: "Status", key: "status", placeholder: "active" }];
  const personalFields: FieldDef[] = [{ label: "Account Name", key: "accountName", placeholder: "e.g. Primary Checking" }, { label: "Bank", key: "bank", placeholder: "e.g. Wells Fargo" }, { label: "Account Type", key: "accountType", placeholder: "e.g. Checking, Savings" }, { label: "Account Number (last 4)", key: "accountNum", placeholder: "XXXX-1234" }, { label: "Balance", key: "balance", placeholder: "e.g. $8,000" }, { label: "Beneficiary", key: "beneficiary", placeholder: "e.g. Payable on Death (POD) name" }, { label: "Notes", key: "notes" }, ...contactFields];
  const portfolioFields: FieldDef[] = [{ label: "Institution", key: "institution", placeholder: "e.g. Fidelity Investments" }, { label: "Account Type", key: "accountType", placeholder: "e.g. Brokerage, Roth IRA" }, { label: "Account Number (last 4)", key: "accountNum", placeholder: "XXXX-1234" }, { label: "Estimated Value", key: "value", placeholder: "e.g. $50,000" }, { label: "Holdings", key: "holdings", placeholder: "e.g. S&P 500 Index" }, { label: "Beneficiary", key: "beneficiary" }, { label: "Contact", key: "contact" }, ...contactFields];
  const retirementFields: FieldDef[] = [{ label: "Account Type", key: "type", placeholder: "e.g. 401(k), IRA, Pension" }, { label: "Employer (if 401k)", key: "employer", placeholder: "Optional" }, { label: "Institution", key: "institution" }, { label: "Account Number (last 4)", key: "accountNum", placeholder: "XXXX-1234" }, { label: "Balance", key: "balance", placeholder: "e.g. $120,000" }, { label: "Contributions", key: "contributions", placeholder: "e.g. $500/month" }, { label: "Vesting", key: "vested", placeholder: "e.g. 100%" }, { label: "Beneficiary", key: "beneficiary" }, ...contactFields];
  const debtFields: FieldDef[] = [{ label: "Account Name", key: "accountName", placeholder: "e.g. Chase Sapphire, Home mortgage" }, { label: "Type", key: "type", placeholder: "Credit card, Mortgage, Auto loan, Student loan, Personal loan, Line of credit" }, { label: "Lender", key: "lender", placeholder: "e.g. Chase, Wells Fargo" }, { label: "Account Number (last 4)", key: "accountNum", placeholder: "XXXX-1234" }, { label: "Balance Owed", key: "balance", placeholder: "e.g. $4,200" }, { label: "Monthly Payment", key: "monthlyPayment", placeholder: "e.g. $350/month" }, { label: "Interest Rate", key: "interestRate", placeholder: "e.g. 6.5%" }, { label: "Payment Due Day", key: "dueDay", placeholder: "e.g. 15th of the month" }, { label: "Co-signer / Joint Holder", key: "cosigner", placeholder: "Optional" }, { label: "Notes", key: "notes", placeholder: "e.g. autopay from checking, payoff instructions" }, ...contactFields];
  const taxFields: FieldDef[] = [{ label: "Tax Year", key: "year", placeholder: "e.g. 2026" }, { label: "Filed Date", key: "filedDate", placeholder: "e.g. Apr 15, 2027" }, { label: "Filed With", key: "filedWith", placeholder: "e.g. TurboTax, H&R Block" }, { label: "Result", key: "refund", placeholder: "e.g. $1,200 refund or $800 owed" }, { label: "Accountant", key: "accountant", placeholder: "Name or Self-prepared" }, { label: "Accountant Phone", key: "accountantPhone", type: "tel" }, { label: "Document Location", key: "documents", placeholder: "e.g. 2026_1040.pdf in Legacy Vault" }, ...contactFields];
  const businessFields: FieldDef[] = [{ label: "Business Name", key: "businessName" }, { label: "Entity Type", key: "type", placeholder: "e.g. LLC, S-Corp, Sole Proprietor" }, { label: "EIN", key: "ein", placeholder: "XX-XXXXXXX" }, { label: "Account Name", key: "accountName", placeholder: "e.g. Primary Checking" }, { label: "Bank", key: "bank" }, { label: "Account Type", key: "accountType", placeholder: "e.g. Checking, Savings" }, { label: "Account Number (last 4)", key: "accountNum", placeholder: "XXXX-1234" }, { label: "Balance", key: "balance", placeholder: "e.g. $8,000" }, { label: "Annual Revenue", key: "revenue", placeholder: "e.g. ~$60,000/year" }, { label: "Accountant", key: "accountant" }, { label: "Accountant Phone", key: "accountantPhone", type: "tel" }, { label: "Notes / Transfer Instructions", key: "notes" }, ...contactFields];

  /* Builds the AddModal's `initial` field values from the record being edited (undefined in add mode). */
  function editInitial(t: Tab, fields: { key: string }[]): Record<string, string> | undefined {
    if (editingItem?.tab !== t) return undefined;
    return Object.fromEntries(fields.map(f => [f.key, String((editingItem.original as any)[f.key] ?? "")]));
  }

  const activePolicies = policies.filter(p => String(p.status ?? "").toLowerCase() === "active").length;
  const kpis = insuranceOnly ? [
    { label: "Insurance Policies", value: String(policies.length), sub: "On file", icon: <Shield size={14} />, dot: ACCENT2 },
    { label: "Active Policies", value: String(activePolicies), sub: "Currently in force", icon: <CheckCircle size={14} />, dot: POS },
    { label: "Beneficiaries Named", value: String(policies.filter(p => p.beneficiary).length), sub: "Policies with a beneficiary", icon: <User size={14} />, dot: ACCENT2 },
    { label: "Documents Attached", value: String(policies.filter(p => p.attachedDoc).length), sub: "Policy copies on file", icon: <FileText size={14} />, dot: WARN },
  ] : [
    { label: "Retirement Accounts", value: String(retirement.length), sub: "401(k), IRA & pension", icon: <DollarSign size={14} />, dot: WARN },
    { label: "Personal Accounts", value: String(personalList.length), sub: personalList.length === 1 ? "Bank account" : "Bank accounts", icon: <User size={14} />, dot: ACCENT2 },
    { label: "Investment Accounts", value: String(investments.length), sub: "Brokerage & retirement", icon: <TrendingUp size={14} />, dot: POS },
    { label: "Tax Years Filed", value: String(taxList.length), sub: "Years on record", icon: <Receipt size={14} />, dot: ACCENT2 },
  ];

  return (
    <div className="fpd-fin">
      <style dangerouslySetInnerHTML={{ __html: FIN_CSS }} />
      <div className="fpd-fin-grain" />

      <div className="wrap">
        {/* ── Hero banner ── */}
        <div className="hbanner">
          <div className="art" style={{ backgroundImage: `linear-gradient(160deg, rgba(91,110,225,0.38), rgba(91,167,214,0.2)), url(${heroFinancialPhoto})` }} />
          <div className="scrim" />
          <div className="hcontent">
            {insuranceOnly ? (<>
              <span className="heyebrow">Every Policy, One Place</span>
              <h1>Life, health, home, and auto — <span className="accent">every policy accounted for.</span></h1>
              <p>Carriers, policy numbers, coverage, and beneficiaries — all where your legacy contacts can find them when it matters.</p>
            </>) : (<>
              <span className="heyebrow">One Ledger, Every Account</span>
              <h1>Banking, investments, and taxes — <span className="accent">organized in one place.</span></h1>
              <p>Personal bank accounts, portfolios, retirement accounts, taxes, and business records — all where your legacy contacts can find them.</p>
            </>)}
            <div className="hactions">
              {insuranceOnly ? (
                <button className="hbtn primary" onClick={() => setShowAdd("insurance")}>
                  <Plus size={15}/> Add Policy
                </button>
              ) : (
                <button className="hbtn primary" onClick={() => setTab("personal")}>
                  <User size={15}/> View Accounts
                </button>
              )}
              <button className="hbtn ghost" onClick={() => contentRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
                <TrendingUp size={15}/> View All Records
              </button>
            </div>
          </div>
        </div>

        {/* ── Header ── */}
        <div className="pg-head">
          <div style={{ minWidth: 0 }}>
            {insuranceOnly ? (<>
              <div className="eyebrow"><Shield size={12} /> Insurance Policies</div>
              <h1 className="pg-h1">Insurance Policies</h1>
              <div className="pg-sub">Life, health, home, auto, and umbrella policies — carriers, coverage, premiums, and beneficiaries.</div>
            </>) : (<>
              <div className="eyebrow"><DollarSign size={12} /> Financial Records</div>
              <h1 className="pg-h1">Financial Records</h1>
              <div className="pg-sub">Personal bank accounts, investments, retirement accounts, debts and loans, taxes, and business information.</div>
            </>)}
          </div>
        </div>

        {/* ── KPI ledger ── */}
        <div className="kpi-stack">
          {kpis.map(k => (
            <div key={k.label} className="kpi-mini">
              <span className="kpi-mini-ico" style={{ background:`linear-gradient(150deg,${k.dot}52,${k.dot}12)`, color: k.dot }}>{k.icon}</span>
              <div className="kpi-mini-txt">
                <div className="kpi-mini-val">{k.value}</div>
                <div className="kpi-mini-lbl">{k.label}</div>
                <div className="kpi-mini-sub"><span className="dt" style={{ background: k.dot }} />{k.sub}</div>
              </div>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        {!insuranceOnly && <div className="seg">
          {tabConfig.filter(t => t.id !== "insurance").map(t => (
            <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
              {t.icon} {t.label}
            </button>
          ))}
        </div>}

        <div ref={contentRef}>
        {/* Optional: fill these tabs from the bank through Plaid (hidden unless switched on). */}
        {!insuranceOnly && (["personal", "portfolios", "retirement", "debts", "business"] as Tab[]).includes(tab) && (
          <div style={{ marginBottom: 16 }}><PlaidConnectPanel business={tab === "business"} onChanged={() => void reload()} /></div>
        )}
        {/* ── Insurance ── */}
        {tab === "insurance" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="toolbar"><button className="btn-primary" onClick={() => setShowAdd("insurance")}><Plus size={14} /> Add Policy</button></div>
            <div className="rlist">
              {policies.map(policy => (
                <div key={policy.id} className="card pad">
                  <div className="rtop">
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
                      <div className="rico"><Shield size={20} /></div>
                      <div>
                        <div className="rtitle">{policy.type}</div>
                        <div className="rsub">{policy.carrier}</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className="rbadge">{policy.status.toUpperCase()}</span>
                      <button className="redit" onClick={() => openEdit("insurance", policy)}><Edit2 size={14} /></button>
                      <button className="redit" aria-label="Delete" onClick={() => askDelete(policy)}><Trash2 size={14} /></button>
                    </div>
                  </div>
                  <div className="rgrid">
                    <div className="tile"><div className="tk">Policy Number</div><div className="tv">{policy.policyNum}</div></div>
                    <div className="tile"><div className="tk">Coverage</div><div className="tv">{policy.coverage}</div></div>
                    <div className="tile"><div className="tk">Premium</div><div className="tv">{policy.premium}</div></div>
                    <div className="tile"><div className="tk">Beneficiary</div><div className="tv">{policy.beneficiary}</div></div>
                    <div className="tile"><div className="tk">Agent / Contact</div><div className="tv">{policy.agent}</div></div>
                  </div>
                  {(policy as any).attachedDoc && <button type="button" className="docpill" style={{ cursor: "pointer", border: "none" }} onClick={() => void openStoredFile((policy as any).attachedDoc, attachmentDisplayName((policy as any).attachedDoc))}><FileText size={12} /> {attachmentDisplayName((policy as any).attachedDoc)}</button>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Personal ── */}
        {tab === "personal" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="toolbar"><button className="btn-primary" onClick={() => setShowAdd("personal")}><Plus size={14} /> Add Account</button></div>
            <div className="rlist">
              {personalList.map(acct => (
                <div key={acct.id} className="card pad">
                  <div className="rtop">
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
                      <div className="rico"><User size={20} /></div>
                      <div>
                        <div className="rtitle">{acct.accountName}</div>
                        <div className="rsub">{acct.bank} · {acct.accountType}</div>
                        <LinkedBadge r={acct} />
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <div className="bigval" style={{ color: "#6FAE8B" }}>{acct.balance}</div>
                      <button className="redit" onClick={() => openEdit("personal", acct)}><Edit2 size={14} /></button>
                      <button className="redit" aria-label="Delete" onClick={() => askDelete(acct)}><Trash2 size={14} /></button>
                    </div>
                  </div>
                  <div className="rgrid">
                    <div className="tile"><div className="tk">Account Number</div><div className="tv">{acct.accountNum}</div></div>
                    <div className="tile"><div className="tk">Beneficiary</div><div className="tv">{acct.beneficiary}</div></div>
                    <div className="tile"><div className="tk">Notes</div><div translate="no" className="tv">{acct.notes}</div></div>
                  </div>
                  <ContactTiles r={acct} />
                  {(acct as any).attachedDoc && <button type="button" className="docpill" style={{ cursor: "pointer", border: "none" }} onClick={() => void openStoredFile((acct as any).attachedDoc, attachmentDisplayName((acct as any).attachedDoc))}><FileText size={12} /> {attachmentDisplayName((acct as any).attachedDoc)}</button>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Investments ── */}
        {tab === "portfolios" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="toolbar"><button className="btn-primary" onClick={() => setShowAdd("portfolios")}><Plus size={14} /> Add Account</button></div>
            <div className="rlist">
              {investments.map(p => (
                <div key={p.id} className="card pad">
                  <div className="rtop">
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
                      <div className="rico"><TrendingUp size={20} /></div>
                      <div>
                        <div className="rtitle">{p.institution}</div>
                        <div className="rsub">{p.accountType} · {p.accountNum}</div>
                        <LinkedBadge r={p} />
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <div className="bigval" style={{ color: "#D99A6B" }}>{p.value}</div>
                      <button className="redit" onClick={() => openEdit("portfolios", p)}><Edit2 size={14} /></button>
                      <button className="redit" aria-label="Delete" onClick={() => askDelete(p)}><Trash2 size={14} /></button>
                    </div>
                  </div>
                  <div className="rgrid">
                    <div className="tile"><div className="tk">Holdings</div><div className="tv">{p.holdings}</div></div>
                    <div className="tile"><div className="tk">Beneficiary</div><div className="tv">{p.beneficiary}</div></div>
                    <div className="tile"><div className="tk">Contact / Login</div><div className="tv">{p.contact}</div></div>
                  </div>
                  <ContactTiles r={p} />
                  {(p as any).attachedDoc && <button type="button" className="docpill" style={{ cursor: "pointer", border: "none" }} onClick={() => void openStoredFile((p as any).attachedDoc, attachmentDisplayName((p as any).attachedDoc))}><FileText size={12} /> {attachmentDisplayName((p as any).attachedDoc)}</button>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Retirement ── */}
        {tab === "retirement" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="toolbar"><button className="btn-primary" onClick={() => setShowAdd("retirement")}><Plus size={14} /> Add Account</button></div>
            <div className="rlist">
              {retirement.map(r => (
                <div key={r.id} className="card pad">
                  <div className="rtop">
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
                      <div className="rico"><DollarSign size={20} /></div>
                      <div>
                        <span className="rtag">{r.type}</span>
                        <div className="rtitle">{r.institution}</div>
                        <div className="rsub">{r.employer && `${r.employer} · `}{r.accountNum}</div>
                        <LinkedBadge r={r} />
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <div className="bigval" style={{ color: "#6FAE8B" }}>{r.balance}</div>
                      <button className="redit" onClick={() => openEdit("retirement", r)}><Edit2 size={14} /></button>
                      <button className="redit" aria-label="Delete" onClick={() => askDelete(r)}><Trash2 size={14} /></button>
                    </div>
                  </div>
                  <div className="rgrid">
                    <div className="tile"><div className="tk">Contributions</div><div className="tv">{r.contributions}</div></div>
                    <div className="tile"><div className="tk">Vested</div><div className="tv">{r.vested}</div></div>
                    <div className="tile"><div className="tk">Beneficiary</div><div className="tv">{r.beneficiary}</div></div>
                  </div>
                  <ContactTiles r={r} />
                  {(r as any).attachedDoc && <button type="button" className="docpill" style={{ cursor: "pointer", border: "none" }} onClick={() => void openStoredFile((r as any).attachedDoc, attachmentDisplayName((r as any).attachedDoc))}><FileText size={12} /> {attachmentDisplayName((r as any).attachedDoc)}</button>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Debts & Loans ── */}
        {tab === "debts" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="toolbar"><button className="btn-primary" onClick={() => setShowAdd("debts")}><Plus size={14} /> Add Debt or Loan</button></div>
            {!debts.length && (
              <div className="card pad"><div className="rsub" style={{ lineHeight: 1.6 }}>
                Credit cards, mortgages, car and student loans, lines of credit. Listing what is owed, and to whom, saves your executor from hunting through statements.
              </div></div>
            )}
            <div className="rlist">
              {debts.map(d => (
                <div key={d.id} className="card pad">
                  <div className="rtop">
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
                      <div className="rico"><CreditCard size={20} /></div>
                      <div>
                        {d.type && <span className="rtag">{d.type}</span>}
                        <div className="rtitle">{d.accountName || d.lender || "Debt"}</div>
                        <div className="rsub">{[d.lender, d.accountNum].filter(Boolean).join(" · ")}</div>
                        <LinkedBadge r={d} />
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <div className="bigval" style={{ color: NEG }}>{d.balance}</div>
                      <button className="redit" onClick={() => openEdit("debts", d)}><Edit2 size={14} /></button>
                      <button className="redit" aria-label="Delete" onClick={() => askDelete(d)}><Trash2 size={14} /></button>
                    </div>
                  </div>
                  <div className="rgrid">
                    <div className="tile"><div className="tk">Monthly Payment</div><div className="tv">{d.monthlyPayment}</div></div>
                    <div className="tile"><div className="tk">Interest Rate</div><div className="tv">{d.interestRate}</div></div>
                    <div className="tile"><div className="tk">Due</div><div className="tv">{d.dueDay}</div></div>
                    <div className="tile"><div className="tk">Co-signer / Joint</div><div className="tv">{d.cosigner}</div></div>
                    <div className="tile"><div className="tk">Notes</div><div translate="no" className="tv">{d.notes}</div></div>
                  </div>
                  <ContactTiles r={d} />
                  {d.attachedDoc && <button type="button" className="docpill" style={{ cursor: "pointer", border: "none" }} onClick={() => void openStoredFile(d.attachedDoc, attachmentDisplayName(d.attachedDoc))}><FileText size={12} /> {attachmentDisplayName(d.attachedDoc)}</button>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Tax Records ── */}
        {tab === "taxes" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="toolbar"><button className="btn-primary" onClick={() => setShowAdd("taxes")}><Plus size={14} /> Add Tax Year</button></div>
            <div className="card pad">
              <div className="rtitle"><Receipt size={18} /> Tax-Deductible Receipts</div>
              <div className="rsub" style={{ lineHeight: 1.6, marginBottom: Object.keys(deductibleByYear).length ? 6 : 0 }}>
                Receipts marked <b>Tax deductible</b> in Receipts &amp; Expenses are totalled here by tax year, so whoever prepares the return can find them in one place.
                {onNavigate && !Object.keys(deductibleByYear).length && <> <button className="linkbtn" onClick={() => openDeductible()}>Open Receipts &amp; Expenses</button></>}
              </div>
              {Object.entries(deductibleByYear).sort(([a], [b]) => Number(b) - Number(a)).map(([year, d]) => (
                <div key={year} className="dedrow">
                  <span style={{ color: TEXT, fontWeight: 600, fontSize: 16 }}>Tax Year {year}</span>
                  <span style={{ color: MUTED, fontSize: 15 }}>{d.count} receipt{d.count === 1 ? "" : "s"}</span>
                  <span style={{ color: TEXT, fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 17 }}>{usd(d.total)}</span>
                  {onNavigate && <button className="linkbtn" onClick={() => openDeductible(year)}>View receipts</button>}
                </div>
              ))}
            </div>
            <div className="rlist">
              {taxList.map(t => (
                <div key={t.id} className="card pad">
                  <div className="rtop">
                    <div className="rtitle" style={{ fontSize: 22.5 }}>Tax Year {t.year}</div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <div className="bigval" style={{ fontSize: 19, color: String(t.refund ?? "").includes("refund") ? "#D99A6B" : NEG }}>{t.refund}</div>
                      <button className="redit" onClick={() => openEdit("taxes", t)}><Edit2 size={14} /></button>
                      <button className="redit" aria-label="Delete" onClick={() => askDelete(t)}><Trash2 size={14} /></button>
                    </div>
                  </div>
                  <div className="rgrid c2">
                    <div className="tile"><div className="tk">Filed Date</div><div className="tv">{t.filedDate}</div></div>
                    <div className="tile"><div className="tk">Filed With</div><div className="tv">{t.filedWith}</div></div>
                    <div className="tile"><div className="tk">Tax Preparer</div><div className="tv">{t.accountant}</div></div>
                    <div className="tile"><div className="tk">Preparer Phone</div><div className="tv">{t.accountantPhone && <a href={`tel:${t.accountantPhone}`} style={{ color: "inherit" }}>{t.accountantPhone}</a>}</div></div>
                    <div className="tile"><div className="tk">Documents</div><div className="tv">{t.documents}</div></div>
                    <div className="tile"><div className="tk">Deductible Receipts</div><div className="tv">
                      {deductibleSummary(String(t.year ?? "").trim())}
                    </div></div>
                  </div>
                  <ContactTiles r={t} />
                  {(t as any).attachedDoc && <button type="button" className="docpill" style={{ cursor: "pointer", border: "none" }} onClick={() => void openStoredFile((t as any).attachedDoc, attachmentDisplayName((t as any).attachedDoc))}><FileText size={12} /> {attachmentDisplayName((t as any).attachedDoc)}</button>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Business ── */}
        {tab === "business" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="toolbar"><button className="btn-primary" onClick={() => setShowAdd("business")}><Plus size={14} /> Add Business</button></div>
            <div className="rlist">
              {bizList.map(b => (
                <div key={b.id} className="card pad">
                  <div className="rtop">
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
                      <div className="rico"><Briefcase size={20} /></div>
                      <div>
                        <div className="rtitle">{b.businessName || b.accountName}</div>
                        {(b.type || b.ein) && <div className="rsub">{b.type}{b.type && b.ein ? " · " : ""}{b.ein && <>EIN: {b.ein}</>}</div>}
                        <LinkedBadge r={b} />
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      {b.balance && <div className="bigval">{b.balance}</div>}
                      <button className="redit" onClick={() => openEdit("business", b)}><Edit2 size={14} /></button>
                      <button className="redit" aria-label="Delete" onClick={() => askDelete(b)}><Trash2 size={14} /></button>
                    </div>
                  </div>
                  <div className="rgrid">
                    {b.businessName && b.accountName && <div className="tile"><div className="tk">Account Name</div><div className="tv">{b.accountName}</div></div>}
                    <div className="tile"><div className="tk">Bank</div><div className="tv">{b.bank}</div></div>
                    {b.accountType && <div className="tile"><div className="tk">Account Type</div><div className="tv">{b.accountType}</div></div>}
                    <div className="tile"><div className="tk">Account Number</div><div className="tv">{b.accountNum}</div></div>
                    <div className="tile"><div className="tk">Annual Revenue</div><div className="tv">{b.revenue}</div></div>
                    <div className="tile"><div className="tk">Accountant</div><div className="tv">{b.accountant}</div></div>
                    <div className="tile"><div className="tk">Accountant Phone</div><div className="tv">{b.accountantPhone && <a href={`tel:${b.accountantPhone}`} style={{ color: "inherit" }}>{b.accountantPhone}</a>}</div></div>
                  </div>
                  <ContactTiles r={b} />
                  {b.notes && <div className="notewarn"><b>Succession Note:</b> {b.notes}</div>}
                  {(b as any).attachedDoc && <button type="button" className="docpill" style={{ cursor: "pointer", border: "none" }} onClick={() => void openStoredFile((b as any).attachedDoc, attachmentDisplayName((b as any).attachedDoc))}><FileText size={12} /> {attachmentDisplayName((b as any).attachedDoc)}</button>}
                </div>
              ))}
            </div>
          </div>
        )}
        </div>

        {showAdd === "insurance" && (() => {
          const isEdit = editingItem?.tab === "insurance";
          const orig = isEdit ? (editingItem!.original as Record<string, any>) : undefined;
          return (
            <AddModal title={isEdit ? "Edit Insurance Policy" : "Add Insurance Policy"} submitLabel={isEdit ? "Save Changes" : undefined}
              fields={insuranceFields} folder="insurance" initial={editInitial("insurance", insuranceFields)} initialDoc={(orig as any)?.attachedDoc ?? null} onClose={closeModal}
              onAdd={async (f, doc) => {
                const record = { id: orig?.id ?? Date.now(), type: f.type || "Policy", carrier: f.carrier || "", policyNum: f.policyNum || "", coverage: f.coverage || "", premium: f.premium || "", beneficiary: f.beneficiary || "", agent: f.agent || "", status: f.status || "active", attachedDoc: doc };
                const ok = await persist("insurance", orig, record, isEdit ? `${record.type} updated` : `${record.type} added${doc ? ` with document "${attachmentDisplayName(doc)}"` : ""}`);
                if (ok) closeModal();
                return ok;
              }} />
          );
        })()}

        {showAdd === "personal" && (() => {
          const isEdit = editingItem?.tab === "personal";
          const orig = isEdit ? (editingItem!.original as Record<string, any>) : undefined;
          return (
            <AddModal title={isEdit ? "Edit Personal Account" : "Add Personal Account"} submitLabel={isEdit ? "Save Changes" : undefined}
              fields={personalFields} locked={isLinked(orig) ? PLAID_LOCKED : undefined} initial={editInitial("personal", personalFields)} initialDoc={(orig as any)?.attachedDoc ?? null} onClose={closeModal}
              onAdd={async (f, doc) => {
                const record = { id: orig?.id ?? Date.now(), accountName: f.accountName || "Account", bank: f.bank || "", accountType: f.accountType || "", accountNum: f.accountNum || "", balance: f.balance || "", beneficiary: f.beneficiary || "", notes: f.notes || "", ...pickContact(f), attachedDoc: doc };
                const ok = await persist("personal", orig, record, isEdit ? `${record.accountName} updated` : `${record.accountName} added${doc ? ` with document "${attachmentDisplayName(doc)}"` : ""}`);
                if (ok) closeModal();
                return ok;
              }} />
          );
        })()}

        {showAdd === "portfolios" && (() => {
          const isEdit = editingItem?.tab === "portfolios";
          const orig = isEdit ? (editingItem!.original as Record<string, any>) : undefined;
          return (
            <AddModal title={isEdit ? "Edit Investment Account" : "Add Investment Account"} submitLabel={isEdit ? "Save Changes" : undefined}
              fields={portfolioFields} locked={isLinked(orig) ? PLAID_LOCKED : undefined} initial={editInitial("portfolios", portfolioFields)} initialDoc={(orig as any)?.attachedDoc ?? null} onClose={closeModal}
              onAdd={async (f, doc) => {
                const record = { id: orig?.id ?? Date.now(), institution: f.institution || "", accountType: f.accountType || "", accountNum: f.accountNum || "", value: f.value || "", holdings: f.holdings || "", beneficiary: f.beneficiary || "", contact: f.contact || "", ...pickContact(f), attachedDoc: doc };
                const ok = await persist("portfolios", orig, record, isEdit ? `${record.institution} updated` : `Investment account added${doc ? ` with document "${attachmentDisplayName(doc)}"` : ""}`);
                if (ok) closeModal();
                return ok;
              }} />
          );
        })()}

        {showAdd === "retirement" && (() => {
          const isEdit = editingItem?.tab === "retirement";
          const orig = isEdit ? (editingItem!.original as Record<string, any>) : undefined;
          return (
            <AddModal title={isEdit ? "Edit Retirement Account" : "Add Retirement Account"} submitLabel={isEdit ? "Save Changes" : undefined}
              fields={retirementFields} locked={isLinked(orig) ? PLAID_LOCKED : undefined} initial={editInitial("retirement", retirementFields)} initialDoc={(orig as any)?.attachedDoc ?? null} onClose={closeModal}
              onAdd={async (f, doc) => {
                const record = { id: orig?.id ?? Date.now(), type: f.type || "", employer: f.employer || "", institution: f.institution || "", accountNum: f.accountNum || "", balance: f.balance || "", contributions: f.contributions || "", vested: f.vested || "", beneficiary: f.beneficiary || "", ...pickContact(f), attachedDoc: doc };
                const ok = await persist("retirement", orig, record, isEdit ? `${record.type || "Retirement account"} updated` : `Retirement account added${doc ? ` with document "${attachmentDisplayName(doc)}"` : ""}`);
                if (ok) closeModal();
                return ok;
              }} />
          );
        })()}

        {showAdd === "debts" && (() => {
          const isEdit = editingItem?.tab === "debts";
          const orig = isEdit ? (editingItem!.original as Record<string, any>) : undefined;
          return (
            <AddModal title={isEdit ? "Edit Debt or Loan" : "Add Debt or Loan"} submitLabel={isEdit ? "Save Changes" : undefined}
              fields={debtFields} locked={isLinked(orig) ? PLAID_LOCKED : undefined} initial={editInitial("debts", debtFields)} initialDoc={(orig as any)?.attachedDoc ?? null} onClose={closeModal}
              onAdd={async (f, doc) => {
                const record = { id: orig?.id ?? Date.now(), accountName: f.accountName || "", type: f.type || "", lender: f.lender || "", accountNum: f.accountNum || "", balance: f.balance || "", monthlyPayment: f.monthlyPayment || "", interestRate: f.interestRate || "", dueDay: f.dueDay || "", cosigner: f.cosigner || "", notes: f.notes || "", ...pickContact(f), attachedDoc: doc };
                const name = record.accountName || record.type || "Debt";
                const ok = await persist("debts", orig, record, isEdit ? `${name} updated` : `${name} added${doc ? ` with document "${attachmentDisplayName(doc)}"` : ""}`);
                if (ok) closeModal();
                return ok;
              }} />
          );
        })()}

        {showAdd === "taxes" && (() => {
          const isEdit = editingItem?.tab === "taxes";
          const orig = isEdit ? (editingItem!.original as Record<string, any>) : undefined;
          return (
            <AddModal title={isEdit ? "Edit Tax Year" : "Add Tax Year"} submitLabel={isEdit ? "Save Changes" : undefined}
              fields={taxFields} folder="taxes" initial={editInitial("taxes", taxFields)} initialDoc={(orig as any)?.attachedDoc ?? null} onClose={closeModal}
              onAdd={async (f, doc) => {
                const record = { year: f.year || "", filedDate: f.filedDate || "", filedWith: f.filedWith || "", refund: f.refund || "", accountant: f.accountant || "", accountantPhone: f.accountantPhone || "", documents: f.documents || doc || "", ...pickContact(f), attachedDoc: doc };
                const ok = await persist("taxes", orig, record, isEdit ? `Tax year ${record.year} updated` : `Tax year ${record.year} added${doc ? ` with document "${attachmentDisplayName(doc)}"` : ""}`);
                if (ok) closeModal();
                return ok;
              }} />
          );
        })()}

        {showAdd === "business" && (() => {
          const isEdit = editingItem?.tab === "business";
          const orig = isEdit ? (editingItem!.original as Record<string, any>) : undefined;
          return (
            <AddModal title={isEdit ? "Edit Business" : "Add Business"} submitLabel={isEdit ? "Save Changes" : undefined}
              fields={businessFields} locked={isLinked(orig) ? PLAID_LOCKED : undefined} initial={editInitial("business", businessFields)} initialDoc={(orig as any)?.attachedDoc ?? null} onClose={closeModal}
              onAdd={async (f, doc) => {
                const record = { id: orig?.id ?? Date.now(), businessName: f.businessName || "", type: f.type || "", ein: f.ein || "", accountName: f.accountName || "", bank: f.bank || "", accountType: f.accountType || "", accountNum: f.accountNum || "", balance: f.balance || "", revenue: f.revenue || "", accountant: f.accountant || "", accountantPhone: f.accountantPhone || "", notes: f.notes || "", ...pickContact(f), attachedDoc: doc };
                const ok = await persist("business", orig, record, isEdit ? `${record.businessName || record.accountName || "Business"} updated` : `${record.businessName || record.accountName || "Business"} added${doc ? ` with document "${attachmentDisplayName(doc)}"` : ""}`);
                if (ok) closeModal();
                return ok;
              }} />
          );
        })()}
      </div>
      {confirmDialog}
    </div>
  );
}
