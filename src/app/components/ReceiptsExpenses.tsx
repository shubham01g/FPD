import { tr } from "../i18n/translate";
import React, { useState, useEffect, useCallback } from "react";
import {
  Camera, FolderOpen, ChevronRight, Download, Mail, CheckCircle, AlertCircle, X,
  Calendar, DollarSign, Building2, FileText, Tag, Folder, Search, Eye, Trash2,
  User, Briefcase, Cpu, Send, Package, ArrowLeft, ReceiptText,
} from "lucide-react";
import { toast } from "sonner";
import { tables } from "../services/supabase";
import { isStoredPath, persistMediaValue, signStoredFile, useStoredFileUrl } from "../services/storedFiles";
import { createZip, downloadBlob } from "../utils/zip";
import { emailReceiptPackage } from "../services/receiptsApi";
import { readReceipt, type ReceiptOcrResult } from "../services/receiptOcr";
import { usePlatform } from "../services/platform";

/* A saved receipt image (vault-documents path), shown through a signed link. */
function ReceiptImage({ value, maxHeight }: { value: string; maxHeight: number }) {
  const url = useStoredFileUrl(value);
  if (!url) return null;
  return <img src={url} alt="Scanned receipt" style={{ width: "100%", maxHeight, objectFit: "contain", borderRadius: 14, background: "#0B1120", border: "1px solid rgba(255,255,255,0.08)" }} />;
}
import { useAuth } from "../context/AuthContext";
import { DocumentScanner, type ScannedDocument } from "./DocumentScanner";

/* ── Royal Vault Blue palette (matched to the redesigned dashboard, calendar, file cabinet, financial records & disaster recovery) ── */
const TEXT    = "#EFF2F9";
const SOFT    = "#BCC5DA";
const MUTED   = "#A3ADC9";
const FAINT   = "#929CBC";
const ACCENT  = "#5B6EE1";
const ACCENT2 = "#5BA7D6";
const POS     = "#5FBE91";
const WARN    = "#D9A55E";
const NEG     = "#D06B6B";

/* Validated categorical set (node scripts/validate_palette.js, --mode dark --surface #101728 — all checks pass).
   Category identity is always carried by the text label beside it; these hues are a secondary cue, not the
   sole channel, so low-frequency categories fold to the neutral OTHER dot rather than getting the 9th+ hue. */
const CAT_HUES = ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#008300", "#9085e9", "#e66767"];
const CAT_OTHER = FAINT;
const CATEGORY_ORDER = ["Dining", "Groceries", "Travel", "Software", "Healthcare", "Fuel", "Office Supplies", "Entertainment"];
const CATEGORY_COLORS: Record<string, string> = Object.fromEntries(CATEGORY_ORDER.map((c, i) => [c, CAT_HUES[i]]));
const catColor = (cat: string) => CATEGORY_COLORS[cat] ?? CAT_OTHER;

/* ── Types ───────────────────────────────────────────────────────── */
interface Receipt {
  id: string;
  section: Section;
  merchant: string;
  amount: number;
  date: string;      // display, e.g. "Mar 3, 2026"
  isoDate: string;   // YYYY-MM-DD; picks the year and month folder
  category: string;
  ocrVerified: boolean;
  confidence: number;
  imageUrl?: string;
  taxYear: number | null;
  taxDeductible: boolean;
}

type NewReceipt = Omit<Receipt, "id" | "section" | "date">;

interface MonthData {
  total: number;
  receipts: Receipt[];
}

type Section = "personal" | "business";
type SectionData = Record<string, MonthData>;

/* Rows come from the `receipts` table. The screen used to open on a
   hardcoded 2026 demo ledger, identical for every account. */
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const receiptCsv = (rows: Receipt[]) => [
  "Date,Merchant,Amount,Category,Tax year,Tax deductible",
  ...rows.map(r => [r.isoDate, r.merchant, r.amount.toFixed(2), r.category, r.taxYear ?? "", r.taxDeductible ? "yes" : "no"]
    .map(v => { const t = String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }).join(",")),
].join("\r\n");

const receiptFileName = (r: Receipt, ext = "jpg") =>
  `${r.isoDate}-${r.merchant.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "receipt"}.${ext}`;

/* Saves the receipt image with a readable name. */
async function downloadReceipt(r: Receipt) {
  if (!isStoredPath(r.imageUrl)) { toast.error("No image is saved with this receipt."); return; }
  try { window.location.href = await signStoredFile(r.imageUrl, receiptFileName(r)); }
  catch (err) { toast.error(`Could not download: ${(err as Error).message}`); }
}

/* Share sheet where the device has one (with the image when possible);
   otherwise the details are copied to the clipboard. */
async function shareReceipt(r: Receipt) {
  const text = `${r.merchant} · $${r.amount.toFixed(2)} · ${r.date}${r.category ? ` · ${r.category}` : ""}`;
  try {
    if (navigator.share) {
      let files: File[] | undefined;
      if (isStoredPath(r.imageUrl)) {
        const blob = await (await fetch(await signStoredFile(r.imageUrl))).blob();
        const f = new File([blob], receiptFileName(r), { type: blob.type || "image/jpeg" });
        if (navigator.canShare?.({ files: [f] })) files = [f];
      }
      await navigator.share({ title: tr(`Receipt — ${r.merchant}`), text, ...(files ? { files } : {}) });
      return;
    }
    await navigator.clipboard.writeText(text);
    toast.success("Receipt details copied to the clipboard");
  } catch (err) {
    if ((err as Error).name !== "AbortError") toast.error("Couldn't share this receipt");
  }
}

/* A month's receipts as a ZIP: the CSV plus each saved image. */
async function downloadMonthPackage(rows: Receipt[], label: string) {
  if (!rows.length) { toast.error("No receipts in this month."); return; }
  const tid = toast.loading("Building the package…");
  const entries: { name: string; content: string | Uint8Array }[] = [{ name: "receipts.csv", content: receiptCsv(rows) }];
  let missing = 0;
  for (const r of rows) {
    if (!isStoredPath(r.imageUrl)) continue;
    try {
      const res = await fetch(await signStoredFile(r.imageUrl));
      if (!res.ok) throw new Error();
      const ext = (r.imageUrl.split(".").pop() ?? "jpg").slice(0, 5);
      entries.push({ name: `images/${receiptFileName(r, ext)}`, content: new Uint8Array(await res.arrayBuffer()) });
    } catch { missing++; }
  }
  downloadBlob(createZip(entries), `receipts-${label.replace(/\s+/g, "-").toLowerCase()}.zip`);
  toast.success(`Package downloaded${missing ? ` (${missing} image${missing === 1 ? "" : "s"} couldn't be included)` : ""}`, { id: tid });
}





const CATEGORY_PICKLIST = [
  "Dining", "Groceries", "Travel", "Software", "Healthcare", "Fuel", "Office Supplies", "Entertainment",
  "Shipping", "Utilities", "Personal Care", "Home & Garden", "Clothing", "Advertising", "Business Meals", "Miscellaneous",
];

const fmt = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

/* Dates are handled as YYYY-MM-DD strings: `new Date("2026-03-01")` is UTC
   midnight, which lands in February for anyone west of Greenwich. */
const yearOf = (iso: string) => Number(iso.slice(0, 4));
const monthOf = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1];
const isValidTaxYear = (s: string) => /^\d{4}$/.test(s) && Number(s) >= 1900 && Number(s) <= 2100;

/* Financial Records > Tax Records "View receipts" drops the year here and
   navigates; this screen reads it once on mount and opens the deductible view. */
export const DEDUCTIBLE_YEAR_KEY = "fpd:receipts-deductible-year";

/* ── CSS — scoped under .fpd-re so nothing else in the app is affected ── */
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

const RE_CSS = `
.fpd-re{position:relative;min-height:100%;background:radial-gradient(1200px 460px at 60% -140px,rgba(91,110,225,0.10),transparent 70%);}
.fpd-re *{box-sizing:border-box;}
.fpd-re-grain{position:absolute;inset:0;z-index:0;pointer-events:none;opacity:.03;mix-blend-mode:overlay;background-image:${GRAIN};}
.fpd-re .wrap{max-width:1240px;margin:0 auto;padding:24px 30px 42px;display:flex;flex-direction:column;gap:18px;position:relative;z-index:1;}

.fpd-re .pg-head{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap;}
.fpd-re .eyebrow{font-size:12.5px;font-weight:600;color:${MUTED};display:flex;align-items:center;gap:7px;}
.fpd-re .pg-h1{font-size:30px;color:${TEXT};font-weight:600;margin:9px 0 5px;letter-spacing:-0.02em;font-family:var(--font-display);}
.fpd-re .pg-sub{color:${MUTED};font-size:16px;max-width:620px;line-height:1.6;}
.fpd-re .ocrbadge{display:inline-flex;align-items:center;gap:7px;padding:8px 14px;border-radius:99px;background:rgba(91,110,225,0.12);border:1px solid rgba(91,110,225,0.3);color:${ACCENT2};font-size:12.5px;font-weight:700;letter-spacing:0.06em;font-family:var(--font-mono);flex-shrink:0;}

.fpd-re .card{background:#101728;border:1px solid rgba(255,255,255,0.06);border-radius:22px;}
.fpd-re .card.pad{padding:26px;}

.fpd-re .btn-primary{display:inline-flex;align-items:center;justify-content:center;gap:9px;padding:15px 22px;border-radius:18px;background:linear-gradient(180deg,#7E6BD8,${ACCENT});color:#fff;font-size:15.5px;font-weight:700;box-shadow:0 14px 30px -14px rgba(91,110,225,0.85),inset 0 1px 0 rgba(255,255,255,0.14);transition:filter .18s,transform .18s;border:none;cursor:pointer;font-family:var(--font-body);width:100%;}
.fpd-re .btn-primary:hover{filter:brightness(1.08);transform:translateY(-1px);}
.fpd-re .btn-ghost{display:inline-flex;align-items:center;gap:7px;padding:10px 16px;border-radius:99px;background:rgba(91,110,225,0.1);border:1px solid rgba(91,110,225,0.28);color:${ACCENT2};font-size:14px;font-weight:700;cursor:pointer;font-family:var(--font-body);transition:background .18s;}
.fpd-re .btn-ghost:hover{background:rgba(91,110,225,0.18);}
.fpd-re .btn-sec{display:inline-flex;align-items:center;gap:7px;padding:9px 15px;border-radius:99px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);color:${MUTED};font-size:14px;font-weight:600;cursor:pointer;font-family:var(--font-body);}

/* section toggle */
.fpd-re .seg{display:flex;gap:3px;padding:3px;border-radius:16px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);}
.fpd-re .seg button{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:10px 15px;border-radius:13px;font-size:14.5px;font-weight:600;color:${MUTED};background:none;border:none;cursor:pointer;font-family:var(--font-body);transition:color .18s,background .18s;}
.fpd-re .seg button.on.personal{background:linear-gradient(180deg,#6FD4A0,${POS});color:#08150F;box-shadow:0 6px 16px -8px rgba(95,190,145,0.7);}
.fpd-re .seg button.on.business{background:linear-gradient(180deg,#7E6BD8,${ACCENT});color:#fff;box-shadow:0 6px 16px -8px rgba(91,110,225,0.8);}

/* year summary */
.fpd-re .yearcard{border-radius:22px;padding:24px 26px;display:flex;align-items:center;justify-content:space-between;gap:20px;flex-wrap:wrap;background:linear-gradient(150deg,#101728,#0B1120);border:1px solid rgba(255,255,255,0.07);}
.fpd-re .yearcard .lbl{font-size:12px;font-family:var(--font-mono);letter-spacing:0.08em;color:${FAINT};margin-bottom:6px;}
.fpd-re .yearcard .val{font-family:var(--font-display);font-size:30px;font-weight:700;color:${TEXT};line-height:1;}
.fpd-re .yearcard .sub{color:${MUTED};font-size:13.5px;margin-top:6px;}
.fpd-re .yearcard .avg{font-family:var(--font-display);font-size:21px;font-weight:700;}

/* breadcrumb */
.fpd-re .crumb{display:flex;align-items:center;gap:6px;color:${MUTED};font-size:13.5px;}

/* month folders */
.fpd-re .month-row{width:100%;display:flex;align-items:center;gap:16px;padding:16px 18px;border-radius:18px;border:1px solid rgba(255,255,255,0.06);background:#101728;cursor:pointer;text-align:left;transition:background .15s,border-color .15s,transform .15s;}
.fpd-re .month-row:hover{background:#141C30;transform:translateY(-1px);}
.fpd-re .month-row.current{border-color:rgba(91,110,225,0.4);background:rgba(91,110,225,0.08);}
.fpd-re .month-row.empty{opacity:.45;cursor:default;}
.fpd-re .month-row.empty:hover{transform:none;background:#101728;}
.fpd-re .month-ico{width:44px;height:44px;border-radius:14px;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:rgba(91,110,225,0.1);border:1px solid rgba(91,110,225,0.22);color:${ACCENT2};}
.fpd-re .month-row.current .month-ico{background:rgba(91,110,225,0.18);color:#fff;}
.fpd-re .month-name{font-size:15.5px;font-weight:600;color:${TEXT};}
.fpd-re .month-sub{color:${MUTED};font-size:13px;margin-top:2px;}
.fpd-re .month-total{font-family:var(--font-display);font-size:18px;font-weight:700;color:${TEXT};flex-shrink:0;}
.fpd-re .current-tag{font-size:9.5px;font-family:var(--font-mono);background:rgba(91,110,225,0.2);color:${ACCENT2};padding:2px 7px;border-radius:99px;font-weight:700;letter-spacing:0.05em;margin-left:8px;}

/* month detail header */
.fpd-re .mdhead{display:flex;align-items:center;gap:16px;flex-wrap:wrap;}
.fpd-re .mdtitle{font-family:var(--font-display);font-size:22px;color:${TEXT};font-weight:600;}
.fpd-re .mdsub{color:${MUTED};font-size:13.5px;margin-top:2px;}
.fpd-re .mdtotal{font-family:var(--font-display);font-size:24px;font-weight:700;color:${TEXT};margin-left:auto;}
.fpd-re .mdacts{display:flex;gap:10px;flex-wrap:wrap;}
.fpd-re .search{display:flex;align-items:center;gap:10px;border-radius:16px;padding:11px 15px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);}
.fpd-re .search input{flex:1;border:none;outline:none;background:transparent;color:${TEXT};font-size:14.5px;font-family:var(--font-body);}
.fpd-re .search input::placeholder{color:${FAINT};}

/* receipt rows */
.fpd-re .receipt-row{width:100%;display:flex;align-items:center;gap:14px;padding:15px 16px;border-radius:16px;border:1px solid rgba(255,255,255,0.06);background:#101728;cursor:pointer;text-align:left;transition:background .15s,transform .15s;}
.fpd-re .receipt-row:hover{background:#141C30;transform:translateY(-1px);}
.fpd-re .receipt-ico{width:42px;height:42px;border-radius:13px;flex-shrink:0;display:flex;align-items:center;justify-content:center;}
.fpd-re .cdot{width:8px;height:8px;border-radius:50%;flex-shrink:0;}
.fpd-re .ocrpill{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;font-family:var(--font-mono);padding:2px 8px;border-radius:99px;font-weight:700;}
.fpd-re .ocrpill.ok{background:rgba(95,190,145,0.14);color:${POS};}
.fpd-re .ocrpill.review{background:rgba(217,165,94,0.14);color:${WARN};}
.fpd-re .ocrpill.ded{background:rgba(91,110,225,0.16);color:${ACCENT2};}
.fpd-re .toprow{display:flex;gap:10px;align-items:stretch;flex-wrap:wrap;}
.fpd-re .toprow .seg{flex:1;min-width:240px;}
.fpd-re .yearsel{padding:0 14px;min-height:44px;border-radius:16px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);color:${TEXT};font-size:14.5px;font-weight:600;font-family:var(--font-body);outline:none;cursor:pointer;}
.fpd-re .tax-box{display:flex;flex-direction:column;gap:12px;padding:14px;border-radius:16px;background:#0F1624;border:1px solid rgba(255,255,255,0.07);}

/* category breakdown */
.fpd-re .catbar-row{display:flex;flex-direction:column;gap:5px;}
.fpd-re .catbar-track{height:7px;border-radius:99px;background:#0F1624;overflow:hidden;}
.fpd-re .catbar-fill{height:100%;border-radius:99px;}

/* backdrop / modal (shared by detail, email, OCR review) */
.fpd-re .backdrop{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(5,8,14,0.78);backdrop-filter:blur(8px);}
.fpd-re .modal{width:100%;max-width:480px;max-height:92vh;overflow-y:auto;background:#101728;border-radius:22px;border:1px solid rgba(255,255,255,0.08);}
.fpd-re .modal-head{padding:20px 24px;background:linear-gradient(135deg,#7E6BD8,${ACCENT});}
.fpd-re .modal-head-top{display:flex;align-items:center;justify-content:space-between;}
.fpd-re .modal-head-title{color:#fff;font-weight:700;font-size:15px;display:flex;align-items:center;gap:9px;}
.fpd-re .modal-head-sub{color:rgba(255,255,255,0.75);font-size:12.5px;margin-top:5px;}
.fpd-re .modal-close{color:rgba(255,255,255,0.75);background:rgba(255,255,255,0.14);border:none;border-radius:9px;padding:6px;cursor:pointer;display:flex;}
.fpd-re .modal-body{padding:22px;display:flex;flex-direction:column;gap:14px;}
.fpd-re .field label{display:block;margin-bottom:6px;font-size:11px;font-weight:600;color:${MUTED};font-family:var(--font-mono);letter-spacing:0.06em;}
.fpd-re .field input,.fpd-re .field select{width:100%;padding:12px 14px;border-radius:14px;background:#0F1624;border:1px solid rgba(255,255,255,0.09);color:${TEXT};font-size:14.5px;outline:none;font-family:var(--font-body);transition:border-color .18s,box-shadow .18s;}
.fpd-re .field input:focus,.fpd-re .field select:focus{border-color:rgba(91,110,225,0.55);box-shadow:0 0 0 3px rgba(91,110,225,0.14);}
.fpd-re .conf-strip{display:flex;border-bottom:1px solid rgba(255,255,255,0.06);}
.fpd-re .conf-cell{flex:1;padding:11px 8px;text-align:center;}
.fpd-re .conf-cell .k{font-size:10px;color:${FAINT};font-family:var(--font-mono);margin-bottom:3px;}
.fpd-re .conf-cell .v{font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:4px;}
.fpd-re .amount-box{display:flex;align-items:center;gap:8px;border-radius:16px;border:1.5px solid rgba(91,110,225,0.5);background:rgba(91,110,225,0.06);padding:13px 16px;}
.fpd-re .amount-box .sign{font-size:20px;color:${ACCENT2};font-weight:300;}
.fpd-re .amount-box input{border:none;outline:none;background:transparent;flex:1;font-size:26px;font-weight:700;color:${TEXT};font-family:var(--font-display);}
.fpd-re .modal-foot{padding:0 22px 22px;}
.fpd-re .foot-note{color:${FAINT};font-size:11.5px;text-align:center;margin-top:10px;line-height:1.5;}
.fpd-re .detail-row{display:flex;align-items:center;justify-content:space-between;padding:12px 0;border-bottom:1px solid rgba(255,255,255,0.06);}
.fpd-re .detail-row:last-child{border-bottom:none;}
.fpd-re .detail-lbl{display:flex;align-items:center;gap:9px;color:${MUTED};font-size:13px;}
.fpd-re .catchip{padding:2px 10px;border-radius:99px;font-size:11.5px;font-family:var(--font-mono);font-weight:700;}
.fpd-re .opt-row{display:flex;align-items:flex-start;gap:12px;border-radius:16px;padding:14px;text-align:left;cursor:pointer;transition:background .15s,border-color .15s;background:#0F1624;border:1.5px solid rgba(255,255,255,0.07);width:100%;}
.fpd-re .opt-row.on{background:rgba(91,110,225,0.08);border-color:rgba(91,110,225,0.4);}
.fpd-re .opt-check{width:18px;height:18px;border-radius:5px;flex-shrink:0;margin-top:1px;border:2px solid rgba(255,255,255,0.18);display:flex;align-items:center;justify-content:center;}
.fpd-re .opt-row.on .opt-check{background:${ACCENT};border-color:${ACCENT};}

@media (max-width:640px){.fpd-re .pg-head{flex-direction:column;align-items:flex-start;}.fpd-re .mdtotal{margin-left:0;}}
`;

/* ── Tax deductible + tax year — shared by the scan review and the detail view ── */
function TaxFields({ deductible, taxYear, onDeductible, onTaxYear }: {
  deductible: boolean; taxYear: string; onDeductible: (v: boolean) => void; onTaxYear: (v: string) => void;
}) {
  return (
    <div className="tax-box">
      <button type="button" className={`opt-row${deductible ? " on" : ""}`} onClick={() => onDeductible(!deductible)}>
        <div className="opt-check">{deductible && <CheckCircle size={11} color="#fff" />}</div>
        <div style={{ flex: 1 }}>
          <div style={{ color: TEXT, fontSize: 13.5, fontWeight: 600, marginBottom: 2 }}>Tax deductible</div>
          <div style={{ color: MUTED, fontSize: 12 }}>Counted in this tax year's total under Financial Records → Tax Records</div>
        </div>
      </button>
      <div className="field">
        <label>TAX YEAR</label>
        <input value={taxYear} onChange={e => onTaxYear(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="e.g. 2026" />
      </div>
    </div>
  );
}

/* ── Receipt Detail Modal ─────────────────────────────────────────── */
function ReceiptDetailModal({ receipt, onClose, onDelete, onSaveTax }: {
  receipt: Receipt; onClose: () => void; onDelete: () => Promise<boolean>;
  onSaveTax: (patch: { tax_year: number | null; tax_deductible: boolean }) => void;
}) {
  const color = catColor(receipt.category);
  const initialTaxYear = String(receipt.taxYear ?? (yearOf(receipt.isoDate) || ""));
  const [deductible, setDeductible] = useState(receipt.taxDeductible);
  const [taxYear, setTaxYear] = useState(initialTaxYear);
  const taxDirty = deductible !== receipt.taxDeductible || taxYear !== initialTaxYear;
  const saveTax = () => {
    if (taxYear && !isValidTaxYear(taxYear)) { toast.error("Enter a 4-digit tax year"); return; }
    if (deductible && !taxYear) { toast.error("Enter the tax year this receipt counts toward"); return; }
    onSaveTax({ tax_year: taxYear ? Number(taxYear) : null, tax_deductible: deductible });
  };
  const details = [
    { label: "Merchant", value: receipt.merchant, icon: <Building2 size={14} /> },
    { label: "Amount", value: fmt(receipt.amount), icon: <DollarSign size={14} /> },
    { label: "Date", value: receipt.date, icon: <Calendar size={14} /> },
    { label: "Category", value: receipt.category, icon: <Tag size={14} /> },
    { label: "OCR Confidence", value: `${receipt.confidence}%`, icon: <Cpu size={14} /> },
  ];

  return (
    <div className="backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <div className="modal-head">
          <div className="modal-head-top">
            <span className="modal-head-title"><ReceiptText size={16} /> {receipt.merchant}</span>
            <button className="modal-close" onClick={onClose}><X size={15} /></button>
          </div>
          <div style={{ fontFamily: "var(--font-display)", fontSize: 32, fontWeight: 700, color: "#fff", marginTop: 12 }}>{fmt(receipt.amount)}</div>
          <div style={{ marginTop: 10 }}>
            {receipt.ocrVerified ? (
              <span className="ocrpill" style={{ background: "rgba(255,255,255,0.2)", color: "#fff" }}><CheckCircle size={11} /> OCR VERIFIED · {receipt.confidence}%</span>
            ) : (
              <span className="ocrpill" style={{ background: "rgba(255,255,255,0.16)", color: "rgba(255,255,255,0.9)" }}><AlertCircle size={11} /> NEEDS REVIEW · {receipt.confidence}%</span>
            )}
          </div>
        </div>

        {receipt.imageUrl && (
          <div style={{ padding: "18px 22px 0" }}>
            <ReceiptImage value={receipt.imageUrl} maxHeight={200} />
          </div>
        )}

        <div className="modal-body">
          {details.map(d => (
            <div key={d.label} className="detail-row">
              <span className="detail-lbl">{d.icon} {d.label}</span>
              {d.label === "Category" ? (
                <span className="catchip" style={{ background: `${color}22`, color }}>{d.value}</span>
              ) : (
                <span style={{
                  color: d.label === "OCR Confidence" ? (receipt.confidence >= 90 ? POS : receipt.confidence >= 75 ? WARN : NEG) : TEXT,
                  fontSize: d.label === "Amount" ? 16 : 14, fontWeight: d.label === "Amount" ? 700 : 500,
                }}>{d.value}</span>
              )}
            </div>
          ))}
          <TaxFields deductible={deductible} taxYear={taxYear} onDeductible={setDeductible} onTaxYear={setTaxYear} />
          {taxDirty && (
            <button className="btn-ghost" style={{ justifyContent: "center" }} onClick={saveTax}>
              <CheckCircle size={14} /> Save Tax Details
            </button>
          )}
        </div>

        <div className="modal-foot" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", gap: 10 }}>
            <button className="btn-ghost" style={{ flex: 1, justifyContent: "center" }} onClick={() => void downloadReceipt(receipt)}>
              <Download size={14} /> Download
            </button>
            <button className="btn-primary" style={{ flex: 1, padding: "11px 16px" }} onClick={() => void shareReceipt(receipt)}>
              <Send size={14} /> Share
            </button>
          </div>
          <button className="btn-sec" style={{ justifyContent: "center", color: NEG, background: "rgba(208,107,107,0.08)", borderColor: "rgba(208,107,107,0.2)" }}
            onClick={async () => { if (!window.confirm(`Delete the ${receipt.merchant} receipt?`)) return; if (await onDelete()) { toast.success("Receipt deleted"); onClose(); } }}>
            <Trash2 size={13} /> Delete Receipt
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Email CPA Modal ───────────────────────────────────────────────── */
function EmailCPAModal({ month, year, section, total, onClose }: { month: string; year: number; section: Section; total: number; onClose: () => void }) {
  const [email, setEmail] = useState("");
  const [includeCSV, setIncludeCSV] = useState(true);
  const [includeImages, setIncludeImages] = useState(true);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSend = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { toast.error("Please enter a valid email address"); return; }
    if (!includeCSV && !includeImages) { toast.error("Choose the CSV, the images, or both"); return; }
    setSending(true);
    try {
      await emailReceiptPackage({ email: email.trim(), year, month: MONTHS.indexOf(month) + 1, section, includeCSV, includeImages });
      setSent(true);
      toast.success(`Package sent to ${email.trim()}`);
    } catch (err) {
      toast.error((err as Error).message);
    }
    setSending(false);
  };

  return (
    <div className="backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <div className="modal-head">
          <div className="modal-head-top">
            <span className="modal-head-title"><Mail size={16} /> Email to CPA</span>
            <button className="modal-close" onClick={onClose}><X size={15} /></button>
          </div>
          <div className="modal-head-sub">{month} {year} · {fmt(total)} total · Sent by email from Final Pass Down</div>
        </div>

        {!sent ? (
          <>
            <div className="modal-body">
              <div className="field">
                <label>CPA EMAIL ADDRESS</label>
                <input value={email} onChange={e => setEmail(e.target.value)} placeholder="cpa@taxfirm.com" type="email" />
              </div>

              <div>
                <label style={{ fontSize: 11, fontFamily: "var(--font-mono)", color: MUTED, letterSpacing: "0.06em", display: "block", marginBottom: 10 }}>EXPORT OPTIONS</label>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <button className={`opt-row${includeCSV ? " on" : ""}`} onClick={() => setIncludeCSV(v => !v)}>
                    <div className="opt-check">{includeCSV && <CheckCircle size={11} color="#fff" />}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ color: TEXT, fontSize: 13.5, fontWeight: 600, marginBottom: 2, display: "flex", alignItems: "center", gap: 7 }}><FileText size={13} /> CSV Summary</div>
                      <div style={{ color: MUTED, fontSize: 12 }}>Merchant, amount, date, category for every receipt</div>
                    </div>
                  </button>
                  <button className={`opt-row${includeImages ? " on" : ""}`} onClick={() => setIncludeImages(v => !v)}>
                    <div className="opt-check">{includeImages && <CheckCircle size={11} color="#fff" />}</div>
                    <div style={{ flex: 1 }}>
                      <div style={{ color: TEXT, fontSize: 13.5, fontWeight: 600, marginBottom: 2, display: "flex", alignItems: "center", gap: 7 }}><Package size={13} /> Image Bundle</div>
                      <div style={{ color: MUTED, fontSize: 12 }}>A private link to each receipt image, valid for 7 days</div>
                    </div>
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", gap: 9, padding: "12px 14px", borderRadius: 14, background: "rgba(91,110,225,0.06)", border: "1px solid rgba(91,110,225,0.16)" }}>
                <CheckCircle size={13} color={ACCENT2} style={{ marginTop: 1, flexShrink: 0 }} />
                <p style={{ color: MUTED, fontSize: 12, lineHeight: 1.6, margin: 0 }}>Your CPA receives an email with the CSV attached and private image links that expire after 7 days. Replies come straight to you.</p>
              </div>
            </div>
            <div className="modal-foot">
              <button className="btn-primary" disabled={sending} onClick={handleSend}>
                {sending ? "Sending…" : <><Send size={15} /> Send Package</>}
              </button>
            </div>
          </>
        ) : (
          <div style={{ padding: "34px 22px", textAlign: "center" }}>
            <div style={{ width: 60, height: 60, borderRadius: "50%", background: "rgba(95,190,145,0.12)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
              <CheckCircle size={30} color={POS} />
            </div>
            <h3 style={{ fontFamily: "var(--font-display)", fontSize: 17, color: TEXT, marginBottom: 8 }}>Package Sent!</h3>
            <p style={{ color: MUTED, fontSize: 13, lineHeight: 1.6 }}>{month} {year} receipt package emailed to<br /><strong style={{ color: ACCENT2 }}>{email}</strong></p>
            <p style={{ color: FAINT, fontSize: 12, marginTop: 8 }}>Image links stay valid for 7 days.</p>
            <button className="btn-ghost" style={{ marginTop: 20 }} onClick={onClose}>Done</button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── OCR Review Modal — confirms fields against the scanned image ──── */
function OCRReviewModal({ doc, onSave, onClose }: { doc: ScannedDocument; onSave: (r: NewReceipt) => Promise<boolean | void>; onClose: () => void }) {
  const today = new Date();
  const [merchant, setMerchant] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`);
  const [category, setCategory] = useState(CATEGORY_PICKLIST[0]);
  const [deductible, setDeductible] = useState(false);
  // Follows the receipt date until the user types a different year.
  const [taxYear, setTaxYear] = useState(String(today.getFullYear()));
  const [taxYearTouched, setTaxYearTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const folder = /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${monthOf(date)} ${yearOf(date)}` : "this month's";

  const changeDate = (v: string) => {
    setDate(v);
    if (!taxYearTouched && /^\d{4}/.test(v)) setTaxYear(v.slice(0, 4));
  };

  /* Real OCR (services/receiptOcr.ts, Tesseract.js in the browser). It
     fills in what it can read; the user confirms or corrects. The fixed
     91/63/88% bars and the always-"verified" 95% are gone. */
  const [ocr, setOcr] = useState<ReceiptOcrResult | null>(null);
  const [ocrState, setOcrState] = useState<"reading" | "done" | "failed">("reading");
  const [ocrPct, setOcrPct] = useState(0);
  const platform = usePlatform();
  useEffect(() => {
    let alive = true;
    // Admin → Settings → "Receipt OCR" off: no automatic reading.
    if (platform.ready && !platform.flags.receiptOCR) { setOcrState("failed"); return; }
    if (!platform.ready) return;
    readReceipt(doc.file, (p) => { if (alive) setOcrPct(p); })
      .then((r) => {
        if (!alive) return;
        setOcr(r);
        setOcrState("done");
        if (r.amount.value != null) setAmount(r.amount.value.toFixed(2));
        if (r.merchant.value) setMerchant(r.merchant.value);
        if (r.isoDate.value) changeDate(r.isoDate.value);
      })
      .catch(() => { if (alive) setOcrState("failed"); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.file, platform.ready, platform.flags.receiptOCR]);

  const confidence = [
    { label: "MERCHANT", pct: ocr?.merchant.value ? ocr.merchant.confidence : null },
    { label: "AMOUNT", pct: ocr?.amount.value != null ? ocr.amount.confidence : null },
    { label: "DATE", pct: ocr?.isoDate.value ? ocr.isoDate.confidence : null },
  ];

  const handleSave = async () => {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) { toast.error("Enter the receipt total"); return; }
    if (taxYear && !isValidTaxYear(taxYear)) { toast.error("Enter a 4-digit tax year"); return; }
    if (deductible && !taxYear) { toast.error("Enter the tax year this receipt counts toward"); return; }
    // "OCR verified" only when the total the user saves is the one OCR read.
    const ocrVerified = ocr?.amount.value != null && Math.abs(ocr.amount.value - amt) < 0.005;
    setSaving(true);
    const ok = await onSave({ merchant: merchant.trim() || "Receipt", amount: amt, isoDate: date, category, ocrVerified,
      confidence: ocr ? ocr.confidence : 0, imageUrl: doc.previewUrl,
      taxYear: taxYear ? Number(taxYear) : null, taxDeductible: deductible });
    setSaving(false);
    if (ok === false) return;
    toast.success(`Receipt saved to ${folder} folder`);
    onClose();
  };

  return (
    <div className="backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <div className="modal-head">
          <div className="modal-head-top">
            <span className="modal-head-title"><Cpu size={15} /> Confirm Receipt Details</span>
            <button className="modal-close" onClick={onClose}><X size={15} /></button>
          </div>
          <div className="modal-head-sub">We read what we could from the scan. Check each field before saving.</div>
        </div>

        <div className="conf-strip">
          {ocrState === "reading" ? (
            <div className="conf-cell" style={{ flex: 1 }}>
              <div className="k">READING RECEIPT</div>
              <div className="v" style={{ color: MUTED }}>{ocrPct ? `${ocrPct}%` : "Starting…"}</div>
            </div>
          ) : ocrState === "failed" ? (
            <div className="conf-cell" style={{ flex: 1 }}>
              <div className="k">COULDN'T READ THE RECEIPT</div>
              <div className="v" style={{ color: WARN }}>Enter the details below</div>
            </div>
          ) : confidence.map(f => (
            <div key={f.label} className="conf-cell">
              <div className="k">{f.label}</div>
              <div className="v" style={{ color: f.pct == null ? MUTED : f.pct >= 90 ? POS : f.pct >= 75 ? WARN : NEG }}>
                {f.pct == null ? "Not found" : `${f.pct}%`}
              </div>
            </div>
          ))}
        </div>

        <div className="modal-body">
          {doc.previewUrl && (
            <img src={doc.previewUrl} alt="Scanned receipt" style={{ width: "100%", maxHeight: 160, objectFit: "contain", borderRadius: 14, background: "#0B1120", border: "1px solid rgba(255,255,255,0.08)" }} />
          )}

          <div className="field">
            <label>TOTAL AMOUNT</label>
            <div className="amount-box">
              <span className="sign">$</span>
              <input value={amount} onChange={e => setAmount(e.target.value)} type="number" step="0.01" placeholder={ocrState === "reading" ? "Reading…" : "0.00"} autoFocus />
            </div>
          </div>

          <div className="field">
            <label>MERCHANT NAME</label>
            <input value={merchant} onChange={e => setMerchant(e.target.value)} placeholder={ocrState === "reading" ? "Reading…" : "Store or business name"} />
          </div>

          <div className="field">
            <label>DATE</label>
            <input value={date} onChange={e => changeDate(e.target.value)} type="date" />
          </div>

          <div className="field">
            <label>CATEGORY</label>
            <select value={category} onChange={e => setCategory(e.target.value)}>
              {CATEGORY_PICKLIST.map(c => <option key={c}>{c}</option>)}
            </select>
          </div>

          <TaxFields deductible={deductible} taxYear={taxYear} onDeductible={setDeductible}
            onTaxYear={v => { setTaxYear(v); setTaxYearTouched(true); }} />
        </div>

        <div className="modal-foot">
          <button className="btn-primary" disabled={saving} onClick={handleSave}>
            {saving ? "Saving…" : <><CheckCircle size={15} /> Save to {folder} Folder</>}
          </button>
          <p className="foot-note">Receipt will be stored under Receipts &gt; {/^\d{4}-\d{2}-\d{2}$/.test(date) ? <>{yearOf(date)} &gt; {monthOf(date)}</> : "the receipt date"}</p>
        </div>
      </div>
    </div>
  );
}

/* ── One receipt in a list ────────────────────────────────────────── */
function ReceiptRow({ r, onOpen, showSection = false }: { r: Receipt; onOpen: (r: Receipt) => void; showSection?: boolean }) {
  const color = catColor(r.category);
  return (
    <button className="receipt-row" onClick={() => onOpen(r)}>
      <div className="receipt-ico" style={{ background: `${color}1E`, border: `1.5px solid ${color}44` }}>
        <FileText size={18} color={color} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, marginBottom: 4 }}>
          <span style={{ color: TEXT, fontWeight: 600, fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.merchant}</span>
          <span style={{ fontFamily: "var(--font-display)", fontSize: 15.5, fontWeight: 700, color: TEXT, flexShrink: 0 }}>{fmt(r.amount)}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ color: MUTED, fontSize: 12 }}>{r.date}</span>
          <span className="cdot" style={{ background: color }} />
          <span style={{ color: MUTED, fontSize: 12 }}>{r.category}</span>
          {showSection && <span style={{ color: MUTED, fontSize: 12 }}>· {r.section === "personal" ? "Personal" : "Business"}</span>}
          {r.ocrVerified
            ? <span className="ocrpill ok"><CheckCircle size={9} /> VERIFIED</span>
            : <span className="ocrpill review"><AlertCircle size={9} /> REVIEW</span>}
          {r.taxDeductible && <span className="ocrpill ded"><Tag size={9} /> DEDUCTIBLE{r.taxYear ? ` · ${r.taxYear}` : ""}</span>}
        </div>
      </div>
      <ChevronRight size={14} color={FAINT} />
    </button>
  );
}

/* ── Tax-deductible receipts for one tax year (personal + business) ── */
function DeductibleView({ year, years, receipts, onYear, onBack, onOpenReceipt }: {
  year: number; years: number[]; receipts: Receipt[];
  onYear: (y: number) => void; onBack: () => void; onOpenReceipt: (r: Receipt) => void;
}) {
  const total = receipts.reduce((s, r) => s + r.amount, 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="card pad" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="mdhead">
          <button className="btn-ghost" onClick={onBack}><ArrowLeft size={14} /> Back</button>
          <div>
            <div className="mdtitle">Tax-Deductible Receipts</div>
            <div className="mdsub">{receipts.length} receipt{receipts.length === 1 ? "" : "s"} · personal and business</div>
          </div>
          <div className="mdtotal">{fmt(total)}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ color: MUTED, fontSize: 13.5 }}>Tax year</span>
          <select className="yearsel" value={year} onChange={e => onYear(Number(e.target.value))}>
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <p style={{ color: MUTED, fontSize: 13, lineHeight: 1.6, margin: 0 }}>
          This total also appears under Financial Records → Tax Records. Open any receipt to change its tax year or remove the deductible mark.
        </p>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {receipts.length === 0 && (
          <div className="card pad" style={{ textAlign: "center", color: MUTED }}>
            <FileText size={28} color={FAINT} style={{ margin: "0 auto 8px" }} />
            <p style={{ fontSize: 14 }}>No receipts marked tax deductible for {year}</p>
          </div>
        )}
        {receipts.map(r => <ReceiptRow key={r.id} r={r} onOpen={onOpenReceipt} showSection />)}
      </div>
    </div>
  );
}

/* ── Month Detail View ─────────────────────────────────────────────── */
function MonthDetail({
  month, year, section, sectionData, onBack, onEmailCPA, onOpenReceipt,
}: {
  month: string; year: number; section: Section; sectionData: SectionData;
  onBack: () => void; onEmailCPA: () => void; onOpenReceipt: (r: Receipt) => void;
}) {
  const data = sectionData[month] ?? { total: 0, receipts: [] };
  const [search, setSearch] = useState("");
  const filtered = data.receipts.filter(r =>
    r.merchant.toLowerCase().includes(search.toLowerCase()) || r.category.toLowerCase().includes(search.toLowerCase())
  );

  const byCategory = Object.entries(
    data.receipts.reduce((acc, r) => { acc[r.category] = (acc[r.category] ?? 0) + r.amount; return acc; }, {} as Record<string, number>)
  ).sort(([, a], [, b]) => b - a);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="card pad" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div className="mdhead">
          <button className="btn-ghost" onClick={onBack}><ArrowLeft size={14} /> Back</button>
          <div>
            <div className="mdtitle" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {month} {year}
              <span className="ocrpill" style={{ background: section === "personal" ? "rgba(95,190,145,0.14)" : "rgba(91,110,225,0.16)", color: section === "personal" ? POS : ACCENT2 }}>
                {section === "personal" ? <User size={9} /> : <Briefcase size={9} />} {section.toUpperCase()}
              </span>
            </div>
            <div className="mdsub">{data.receipts.length} receipt{data.receipts.length === 1 ? "" : "s"}</div>
          </div>
          <div className="mdtotal">{fmt(data.total)}</div>
        </div>

        <div className="mdacts">
          <button className="btn-ghost" style={{ flex: 1, justifyContent: "center" }} onClick={() => void downloadMonthPackage(data.receipts, `${month} ${year} ${section}`)}>
            <Download size={14} /> Download Package
          </button>
          <button className="btn-primary" style={{ flex: 1, padding: "10px 16px" }} onClick={onEmailCPA}>
            <Mail size={14} /> Email to CPA
          </button>
        </div>

        <div className="search">
          <Search size={14} color={FAINT} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search receipts…" />
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {filtered.length === 0 && (
          <div className="card pad" style={{ textAlign: "center", color: MUTED }}>
            <FileText size={28} color={FAINT} style={{ margin: "0 auto 8px" }} />
            <p style={{ fontSize: 14 }}>No receipts found</p>
          </div>
        )}
        {filtered.map(r => <ReceiptRow key={r.id} r={r} onOpen={onOpenReceipt} />)}

        {byCategory.length > 0 && (
          <div className="card pad" style={{ marginTop: 6 }}>
            <h4 style={{ fontFamily: "var(--font-display)", fontSize: 15, color: TEXT, marginBottom: 14 }}>Spend by Category</h4>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {byCategory.map(([cat, amt]) => {
                const color = catColor(cat);
                return (
                  <div key={cat} className="catbar-row">
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 7, color: TEXT, fontSize: 13, fontWeight: 500 }}>
                        <span className="cdot" style={{ background: color }} /> {cat}
                      </span>
                      <span style={{ color: TEXT, fontSize: 13, fontFamily: "var(--font-mono)", fontWeight: 600 }}>{fmt(amt)}</span>
                    </div>
                    <div className="catbar-track">
                      <div className="catbar-fill" style={{ width: `${(amt / data.total) * 100}%`, background: color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Main Component ───────────────────────────────────────────────── */
export function ReceiptsExpenses() {
  const { authUser } = useAuth();
  const currentYear = new Date().getFullYear();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [section, setSection] = useState<Section>("personal");
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [view, setView] = useState<"directory" | "month" | "deductible">("directory");
  const [selectedMonth, setSelectedMonth] = useState<string>("June");
  const [dedYear, setDedYear] = useState(currentYear);
  const [selectedReceipt, setSelectedReceipt] = useState<Receipt | null>(null);
  const [showEmail, setShowEmail] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [pendingDoc, setPendingDoc] = useState<ScannedDocument | null>(null);
  const currentMonth = MONTHS[new Date().getMonth()];

  /* Arriving from Financial Records > Tax Records "View receipts". */
  useEffect(() => {
    try {
      const y = Number(sessionStorage.getItem(DEDUCTIBLE_YEAR_KEY));
      sessionStorage.removeItem(DEDUCTIBLE_YEAR_KEY);
      if (y) { setDedYear(y); setView("deductible"); }
    } catch { /* storage blocked: open on the directory */ }
  }, []);

  /* Rows come from the `receipts` table, flat with a date. The month ledger
     for the chosen year is derived below rather than stored. */
  const reload = useCallback(async () => {
    if (!authUser) return;
    const { data, error } = await tables.receipts.list(authUser.id);
    if (error) { toast.error(`Could not load receipts: ${error.message}`); return; }
    setReceipts((data ?? []).map(r => {
      const iso = String(r.receipt_date ?? r.created_at ?? "").slice(0, 10);
      const [y, m, d] = iso.split("-").map(Number);
      return {
        id: String(r.id),
        section: String(r.section ?? "personal") as Section,
        merchant: String(r.merchant ?? ""),
        amount: Number(r.amount ?? 0),
        date: y ? new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "",
        isoDate: iso,
        category: String(r.category ?? ""),
        ocrVerified: Boolean(r.ocr_verified),
        confidence: Number(r.ocr_confidence ?? 0),
        imageUrl: (r.image_url as string | null) ?? undefined,
        taxYear: r.tax_year == null ? null : Number(r.tax_year),
        taxDeductible: Boolean(r.tax_deductible),
      };
    }));
  }, [authUser]);

  useEffect(() => { void reload(); }, [reload]);

  const sectionReceipts = receipts.filter(r => r.section === section);
  const yearOptions = Array.from(new Set([currentYear, selectedYear, ...sectionReceipts.map(r => yearOf(r.isoDate))]))
    .filter(Number.isFinite).sort((a, b) => b - a);

  const activeData: SectionData = MONTHS.reduce((acc, m) => { acc[m] = { total: 0, receipts: [] }; return acc; }, {} as SectionData);
  for (const r of sectionReceipts) {
    if (yearOf(r.isoDate) !== selectedYear) continue;
    const bucket = activeData[monthOf(r.isoDate)];
    if (!bucket) continue;
    bucket.receipts.push(r);
    bucket.total += r.amount;
  }
  const yearTotal = Object.values(activeData).reduce((s, m) => s + m.total, 0);
  const monthsWithData = Object.entries(activeData).sort((a, b) => MONTHS.indexOf(b[0]) - MONTHS.indexOf(a[0]));
  const monthsTracked = monthsWithData.filter(([, m]) => m.receipts.length > 0).length;

  const deductible = receipts.filter(r => r.taxDeductible);
  const dedYears = Array.from(new Set([dedYear, ...deductible.map(r => r.taxYear).filter((y): y is number => y != null)])).sort((a, b) => b - a);
  const dedList = deductible.filter(r => r.taxYear === dedYear);

  const addReceipt = async (r: NewReceipt) => {
    if (!authUser) return;
    // Fall back to the 1st of the open month folder if the date is missing.
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(r.isoDate)
      ? r.isoDate
      : `${selectedYear}-${String(MONTHS.indexOf(selectedMonth || currentMonth) + 1).padStart(2, "0")}-01`;

    // The scan is a blob: URL in browser memory; store the image itself.
    let imagePath: string | null = null;
    try {
      imagePath = await persistMediaValue(authUser.id, r.imageUrl, r.merchant || "receipt");
    } catch (err) {
      toast.error(`The receipt image couldn't be saved: ${(err as Error).message}`);
      return false;
    }

    const { error } = await tables.receipts.add(authUser.id, {
      section,
      merchant: r.merchant,
      amount: r.amount,
      receipt_date: iso,
      category: r.category || null,
      ocr_verified: r.ocrVerified,
      ocr_confidence: r.confidence || null,
      image_url: imagePath,
      tax_year: r.taxYear,
      tax_deductible: r.taxDeductible,
    });
    if (error) { toast.error(`Could not save receipt: ${error.message}`); return false; }
    await reload();
    return true;
  };

  const updateTax = async (id: string, patch: { tax_year: number | null; tax_deductible: boolean }) => {
    const { error } = await tables.receipts.update(id, patch);
    if (error) { toast.error(`Could not save: ${error.message}`); return; }
    toast.success("Tax details saved");
    setSelectedReceipt(null);
    await reload();
  };

  const deleteReceipt = async (id: string) => {
    const { error } = await tables.receipts.remove(id);
    if (error) { toast.error(`Could not delete: ${error.message}`); return false; }
    await reload();
    return true;
  };

  const accent = section === "personal" ? POS : ACCENT2;

  return (
    <div className="fpd-re">
      <style dangerouslySetInnerHTML={{ __html: RE_CSS }} />
      <div className="fpd-re-grain" />

      <div className="wrap">
        <div className="pg-head">
          <div style={{ minWidth: 0 }}>
            <div className="eyebrow"><ReceiptText size={12} /> Receipts &amp; Expenses</div>
            <h1 className="pg-h1">Receipts &amp; Expenses</h1>
            <div className="pg-sub">Scan or upload receipts, auto-categorize spending, and hand your CPA a ready-to-file package — every month, organized by folder.</div>
          </div>
          <div className="ocrbadge"><Cpu size={13} /> OCR ACTIVE</div>
        </div>

        <div className="toprow">
          <div className="seg">
            {(["personal", "business"] as Section[]).map(s => (
              <button key={s} className={`${section === s ? "on " + s : ""}`} onClick={() => { setSection(s); setView("directory"); }}>
                {s === "personal" ? <User size={14} /> : <Briefcase size={14} />} {s === "personal" ? "Personal" : "Business"}
              </button>
            ))}
          </div>
          {view !== "deductible" && (
            <select className="yearsel" aria-label="Year" value={selectedYear} onChange={e => { setSelectedYear(Number(e.target.value)); setView("directory"); }}>
              {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
        </div>

        {view === "deductible" ? (
          <DeductibleView
            year={dedYear}
            years={dedYears}
            receipts={dedList}
            onYear={setDedYear}
            onBack={() => setView("directory")}
            onOpenReceipt={setSelectedReceipt}
          />
        ) : view === "directory" ? (
          <>
            <button className="btn-primary" onClick={() => setShowScanner(true)}>
              <Camera size={17} /> Scan / Upload {section === "personal" ? "Personal" : "Business"} Receipt
            </button>

            <div className="yearcard">
              <div>
                <div className="lbl">{section.toUpperCase()} · {selectedYear}{selectedYear === currentYear ? " YTD" : ""}</div>
                <div className="val">{fmt(yearTotal)}</div>
                <div className="sub">{monthsTracked} month{monthsTracked === 1 ? "" : "s"} tracked</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="lbl">AVG / MONTH</div>
                <div className="avg" style={{ color: accent }}>{fmt(monthsTracked ? yearTotal / monthsTracked : 0)}</div>
              </div>
            </div>

            <button className="btn-ghost" style={{ alignSelf: "flex-start" }}
              onClick={() => { setDedYear(dedYears.includes(selectedYear) ? selectedYear : dedYears[0] ?? currentYear); setView("deductible"); }}>
              <Tag size={14} /> Tax-Deductible Receipts{deductible.length ? ` (${deductible.length})` : ""}
            </button>

            <div className="crumb">
              <Folder size={13} color={accent} />
              <span style={{ color: accent, fontWeight: 600 }}>{section === "personal" ? "Personal" : "Business"} Receipts</span>
              <ChevronRight size={12} /> <span>{selectedYear}</span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {monthsWithData.map(([month, data]) => {
                const isCurrent = month === currentMonth && selectedYear === currentYear;
                const hasReceipts = data.receipts.length > 0;
                return (
                  <button key={month} className={`month-row${isCurrent ? " current" : ""}${!hasReceipts ? " empty" : ""}`}
                    onClick={() => { if (!hasReceipts && !isCurrent) return; setSelectedMonth(month); setView("month"); }}>
                    <div className="month-ico">{hasReceipts ? <FolderOpen size={19} /> : <Folder size={19} />}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center" }}>
                        <span className="month-name">{month}</span>
                        {isCurrent && <span className="current-tag">CURRENT</span>}
                      </div>
                      <div className="month-sub">{data.receipts.length} receipt{data.receipts.length === 1 ? "" : "s"}</div>
                    </div>
                    <span className="month-total">{fmt(data.total)}</span>
                    <ChevronRight size={14} color={FAINT} />
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <MonthDetail
            month={selectedMonth}
            year={selectedYear}
            section={section}
            sectionData={activeData}
            onBack={() => setView("directory")}
            onEmailCPA={() => setShowEmail(true)}
            onOpenReceipt={setSelectedReceipt}
          />
        )}
      </div>

      <DocumentScanner
        open={showScanner}
        onClose={() => setShowScanner(false)}
        folder="financial"
        onUpload={doc => { setShowScanner(false); setPendingDoc(doc); }}
      />

      {pendingDoc && (
        <OCRReviewModal
          doc={pendingDoc}
          onClose={() => setPendingDoc(null)}
          onSave={r => addReceipt(r)}
        />
      )}

      {selectedReceipt && (
        <ReceiptDetailModal
          key={selectedReceipt.id}
          receipt={selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
          onDelete={() => deleteReceipt(selectedReceipt.id)}
          onSaveTax={patch => updateTax(selectedReceipt.id, patch)}
        />
      )}

      {showEmail && (
        <EmailCPAModal month={selectedMonth} year={selectedYear} section={section} total={activeData[selectedMonth]?.total ?? 0} onClose={() => setShowEmail(false)} />
      )}
    </div>
  );
}
