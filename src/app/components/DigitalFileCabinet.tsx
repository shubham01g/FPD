import React, { useState, useRef, useCallback, useEffect, useMemo } from "react";
import {
  Folder, FolderOpen, FileText, Image, Film, Archive,
  Upload, Plus, ChevronRight, Search, Grid, List,
  Download, Eye, Trash2, X, ArrowLeft, Lock, Star,
  Shield, Clock, Pencil, RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { useDemo, type Doc, type VaultFolder } from "../context/DemoContext";
import { usePlatform } from "../services/platform";
import { checkUpload, showQuotaRefusal } from "../utils/storageQuota";
import { db } from "../services/supabase";
import { ScanButton } from "./DocumentScanner";
import { SecretVaultPanel } from "./SecretVaultPanel";
import { FilePreviewModal } from "./FilePreviewModal";
// Attachments from other sections (Warranties, Pets, Trips...) arrive here as
// ordinary vault_documents rows marked linked (DemoContext.linkStoredDoc).
import heroCabinetPhoto from "../../imports/filecabinet_hero_photo.webp";

/* ── Royal Vault Blue palette (matched to the redesigned dashboard, calendar & AI assistant) ── */
const TEXT    = "#EFF2F9";
const SOFT    = "#BCC5DA";
const MUTED   = "#A3ADC9";
const FAINT   = "#929CBC";
const ACCENT  = "#5B6EE1";
const ACCENT2 = "#5BA7D6";
const POS     = "#5FBE91";
const NEG     = "#D06B6B";

/* Icon-chip tone → colour, same gradient language as the redesigned
   dashboard/calendar "At a Glance" stat cards. */
const KPI_TONES: Record<string, { bg: string; fg: string }> = {
  sky:      { bg: "linear-gradient(150deg, rgba(91,167,214,0.34), rgba(91,167,214,0.08))",   fg: "#9FD3EE" },
  mint:     { bg: "linear-gradient(150deg, rgba(111,174,139,0.34), rgba(111,174,139,0.08))",  fg: "#A9DABC" },
  good:     { bg: "linear-gradient(150deg, rgba(95,190,145,0.30), rgba(95,190,145,0.09))",    fg: "#A9E6C4" },
  critical: { bg: "linear-gradient(150deg, rgba(208,107,107,0.32), rgba(208,107,107,0.08))",  fg: "#F0A9A9" },
  violet:   { bg: "linear-gradient(150deg, rgba(126,107,216,0.34), rgba(126,107,216,0.08))",  fg: "#C9BFF0" },
};

interface FolderFile {
  id: string; name: string;
  type: "pdf" | "image" | "video" | "doc" | "other" | "folder";
  size?: string; modified?: string; count?: number;
  locked?: boolean; starred?: boolean; thumbnail?: string;
  /* Storage path in vault-documents — only set for real uploads (docsForFolder).
     Seeded folder placeholders and docSyncStore-bridged files from other
     sections never got a real path recorded, so they stay undefined; the
     preview/download handlers below treat that as "nothing to open" rather
     than faking success. */
  filePath?: string;
  /* Sub-folder (set of documents) the file is filed under, if any. */
  subCategory?: string;
  /* Set for attachments filed here from another section (Warranties,
     Pets...): shown as a badge, and deleting removes only the cabinet row. */
  sourceSection?: string;
}

interface Cabinet {
  id: string; label: string; color: string; emoji: string;
  description: string; acceptedTypes: string; files: FolderFile[];
  subFolders?: string[];
  /* A user-created folder (vault_folders row) rather than a built-in one. */
  custom?: boolean;
}

/* Custom folders take anything the built-in folders do. */
const CUSTOM_ACCEPT = "application/pdf,.pdf,.doc,.docx,image/*,video/*";

function folderToCabinet(f: VaultFolder): Cabinet {
  return {
    id: f.id, label: f.name, color: f.color, emoji: "📁",
    description: f.description || "Your own folder — group related documents into sub-folders.",
    acceptedTypes: CUSTOM_ACCEPT, files: [], subFolders: [], custom: true,
  };
}

/* Create / rename dialog for folders and sub-folders. */
type FolderDialog =
  | { mode: "folder" }
  | { mode: "sub"; parent: Cabinet }
  | { mode: "rename"; folder: VaultFolder };

function FolderModal({ dialog, onClose, onSave }: {
  dialog: FolderDialog; onClose: () => void;
  onSave: (name: string, desc: string) => Promise<void>;
}) {
  const [name, setName] = useState(dialog.mode === "rename" ? dialog.folder.name : "");
  const [desc, setDesc] = useState("");
  const [saving, setSaving] = useState(false);
  const title = dialog.mode === "folder" ? "New Custom Folder"
    : dialog.mode === "sub" ? `New Sub-folder in ${dialog.parent.label}` : "Rename Folder";
  const submit = async () => {
    if (!name.trim()) { toast.error("Folder name required"); return; }
    setSaving(true);
    try { await onSave(name, desc); } finally { setSaving(false); }
  };
  return (
    <div className="backdrop" onClick={onClose}>
      <div className="card modal" onClick={e => e.stopPropagation()}>
        <div className="modal-head"><h3>{title}</h3><button onClick={onClose}><X size={15}/></button></div>
        <div className="field">
          <label>{dialog.mode === "sub" ? "SUB-FOLDER NAME *" : "FOLDER NAME *"}</label>
          <input autoFocus value={name} onChange={e => setName(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") void submit(); }}
            placeholder={dialog.mode === "sub" ? "e.g. Appraisals" : "e.g. Estate Sale"}/>
        </div>
        {dialog.mode === "folder" && (
          <div className="field">
            <label>DESCRIPTION (optional)</label>
            <input value={desc} onChange={e => setDesc(e.target.value)} placeholder="What this folder is for"/>
          </div>
        )}
        <div className="modal-acts">
          <button className="save" onClick={() => void submit()} disabled={saving}>
            {saving ? "Saving..." : dialog.mode === "rename" ? "Save" : "Create"}
          </button>
          <button className="cancel" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/* Folder taxonomy only. Every `files` array is intentionally empty: the
   cabinet's contents are the account's own uploads, read from
   DemoContext.docs (vault_documents) and merged in by docsForFolder below.
   These arrays used to ship sample documents — "Last Will & Testament",
   "1967 Mustang - Title", "Michael's Wedding 2022" - that every new user saw
   in their vault before uploading anything. */
const cabinets: Cabinet[] = [
  {
    id:"legal", label:"Legal Documents", color:"#6E90C9", emoji:"⚖️",
    description:"Wills, trusts, power of attorney, contracts & deeds",
    acceptedTypes:"application/pdf,.pdf,.doc,.docx",
    subFolders:["Wills & Trusts","Power of Attorney","Property Deeds","Contracts","Court Documents"],
    files:[],
  },
  {
    id:"financial", label:"Financial Records", color:"#D99A6B", emoji:"💰",
    description:"Tax returns, bank statements, investment reports",
    acceptedTypes:"application/pdf,.pdf,.xlsx,.csv",
    subFolders:["Tax Returns","Bank Statements","Investment Reports","Loan Documents"],
    files:[],
  },
  {
    id:"medical", label:"Medical Records", color:"#FC8181", emoji:"🏥",
    description:"Health records, test results, prescriptions, insurance cards",
    acceptedTypes:"application/pdf,.pdf,image/*,.jpg,.jpeg,.png",
    subFolders:["Test Results","Prescriptions","Surgery Records","Vaccination Records","Insurance Cards"],
    files:[],
  },
  {
    id:"taxes", label:"Tax Records", color:"#F6AD55", emoji:"📋",
    description:"Filed returns, W-2s, 1099s, receipts and deductions",
    acceptedTypes:"application/pdf,.pdf,.xlsx,.csv",
    subFolders:["Filed Returns","W-2 & 1099s","Business Expenses","Deductions","Correspondence with IRS"],
    files:[],
  },
  {
    id:"property", label:"Property & Real Estate", color:"#ED8936", emoji:"🏠",
    description:"Deeds, mortgage docs, HOA, home inspection, rental leases",
    acceptedTypes:"application/pdf,.pdf,image/*",
    subFolders:["Primary Residence","Rental Properties","HOA Documents","Home Improvements","Appraisals"],
    files:[],
  },
  {
    id:"vehicles", label:"Vehicles", color:"#6FAE8B", emoji:"🚗",
    description:"Titles, registration, insurance, loan documents",
    acceptedTypes:"application/pdf,.pdf,image/*",
    subFolders:["Titles & Registration","Insurance","Loan Documents","Service Records"],
    files:[],
  },
  {
    id:"utilities", label:"Utilities & Services", color:"#D68FA8", emoji:"⚡",
    description:"Electric, gas, water, internet, phone, HOA monthly bills",
    acceptedTypes:"application/pdf,.pdf,image/*",
    subFolders:["Electric","Natural Gas","Water & Sewer","Internet","HOA","Phone & Cable"],
    files:[],
  },
  {
    id:"insurance", label:"Insurance Policies", color:"#6FAE8B", emoji:"🛡️",
    description:"Life, health, home, auto, umbrella — all policies",
    acceptedTypes:"application/pdf,.pdf",
    subFolders:["Life Insurance","Health Insurance","Home Insurance","Auto Insurance","Umbrella"],
    files:[],
  },
  {
    id:"pets", label:"Pet Records", color:"#F6AD55", emoji:"🐾",
    description:"Vet records, vaccination history, microchip, pet insurance",
    acceptedTypes:"application/pdf,.pdf,image/*",
    subFolders:["Vaccination Records","Vet Visits","Medications","Microchip Info","Pet Insurance"],
    files:[],
  },
  {
    id:"personal", label:"Personal Letters & Messages", color:"#E53E3E", emoji:"💌",
    description:"Personal letters, final messages, life advice for loved ones",
    acceptedTypes:"application/pdf,.pdf,.doc,.docx",
    subFolders:["Letters to Family","Life Story","Final Messages","Personal Writings"],
    files:[],
  },
  {
    id:"photos", label:"Photo Albums", color:"#F6AD55", emoji:"📷",
    description:"Family photos, scanned albums, important photographs",
    acceptedTypes:"image/*,.jpg,.jpeg,.png,.heic,.tiff",
    subFolders:["Family Events","Holidays","Milestones","Historical","Kids & Grandkids"],
    files:[],
  },
  {
    id:"videos", label:"Video Messages", color:"#6FAE8B", emoji:"🎥",
    description:"Video messages for loved ones — delivered after passing",
    acceptedTypes:"video/*,.mp4,.mov,.avi",
    subFolders:["Family Messages","Life Story Videos","Funeral Instructions"],
    files:[],
  },
  {
    id:"keepsakes", label:"Keepsakes & Collectibles", color:"#6FAE8B", emoji:"🏺",
    description:"Photos and records of heirlooms, collectibles, and sentimental items",
    acceptedTypes:"image/*,.jpg,.jpeg,.png,application/pdf",
    subFolders:["Jewelry","Coins & Currency","Art","Military Memorabilia","Family Heirlooms"],
    files:[],
  },
  {
    id:"digital", label:"Digital Assets", color:"#D68FA8", emoji:"₿",
    description:"Cryptocurrency, online accounts, passwords, domains",
    acceptedTypes:"application/pdf,.txt,.pdf",
    subFolders:["Cryptocurrency","Online Accounts","Domains","Social Media","Passwords"],
    files:[],
  },
  {
    id:"awards", label:"Awards & Achievements", color:"#F6AD55", emoji:"🏆",
    description:"Military medals, professional certificates, degrees, recognition",
    acceptedTypes:"image/*,.pdf,.jpg,.jpeg,.png",
    subFolders:["Military Service","Professional","Academic","Community","Sports"],
    files:[],
  },
  {
    id:"goals", label:"Goals & Life Plans", color:"#D99A6B", emoji:"🎯",
    description:"Personal goals, bucket list, life plans, vision documents",
    acceptedTypes:"application/pdf,.pdf,.doc,.docx",
    subFolders:["Personal Goals","Financial Goals","Family Goals","Completed Goals"],
    files:[],
  },
  {
    id:"weapons_locker", label:"Weapons Locker", color:"#F6AD55", emoji:"⚔️",
    description:"Non-firearm bladed weapons, edged tools, antique swords, and knives",
    acceptedTypes:"application/pdf,.pdf,image/*",
    subFolders:["Knives","Swords & Blades","Antiques","Other"],
    files:[],
  },
  {
    id:"firearms", label:"Firearms Registry", color:"#FC8181", emoji:"🔒",
    description:"Serial numbers, registration docs, safe information (encrypted)",
    acceptedTypes:"application/pdf,.pdf,image/*",
    subFolders:["Registrations","Purchase Records","Safe Information"],
    files:[],
  },
  {
    id:"warranties", label:"Warranties", color:"#6FAE8B", emoji:"🛡️",
    description:"Product warranties, extended protection plans, and proof of purchase",
    acceptedTypes:"application/pdf,.pdf,image/*",
    subFolders:["Electronics","Appliances","Vehicles","Home & HVAC","Other"],
    files:[],
  },
  {
    id:"ids", label:"IDs & Licensing", color:"#6FAE8B", emoji:"🪪",
    description:"Government IDs, driver's license, passport & professional licenses",
    acceptedTypes:"application/pdf,.pdf,image/*",
    subFolders:["Government IDs","Driver's License & Passport","Professional Licenses","Certifications"],
    files:[],
  },
  {
    id:"daycare", label:"Daycare & Childcare", color:"#F6AD55", emoji:"🧸",
    description:"Enrollment, immunization records, authorizations & provider info",
    acceptedTypes:"application/pdf,.pdf,image/*",
    subFolders:["Enrollment","Immunization Records","Emergency Authorization","Provider Contracts"],
    files:[],
  },
  {
    id:"places", label:"Favorite Places", color:"#D99A6B", emoji:"📍",
    description:"Meaningful restaurants, parks, travel spots & family places",
    acceptedTypes:"application/pdf,.pdf,image/*",
    subFolders:["Restaurants","Parks & Nature","Travel","Family Spots"],
    files:[],
  },
  {
    id:"secret", label:"Secret Vault", color:"#E53E3E", emoji:"🔐",
    description:"Ultra-sensitive items — locked behind your Secret Vault PIN",
    acceptedTypes:"*/*",
    files:[],
  },
];

/* Refined per-folder accent — one harmonised family (the same nine hues used
   in the Calendar's SRC map) instead of the original web-safe rainbow, so the
   File Cabinet reads as one product with the rest of the redesigned portal.
   The Secret Vault keeps a dedicated "locked" red since it is the one folder
   gated behind a PIN. Underlying folder data (files, sub-folders, emoji) is
   untouched — only the display accent is recoloured here. */
const RAMP = ["#5BA7D6","#5BA7D6","#7E6BD8","#6F9E94","#6FAE8B","#97A2C6","#7E6BD8","#5BA7D6","#5B6EE1"];
const themedCabinets: Cabinet[] = cabinets.map((c, i) => ({
  ...c, color: c.id === "secret" ? NEG : RAMP[i % RAMP.length],
}));

function getIcon(type: string, color = ACCENT2, size = 28) {
  if (type === "folder") return <Folder size={size} color={color} fill={`${color}22`}/>;
  if (type === "image")  return <Image size={size} color="#D9A55E"/>;
  if (type === "video")  return <Film  size={size} color="#FFFFFF"/>;
  if (type === "pdf" || type === "doc") return <FileText size={size} color={color}/>;
  if (type === "other") return <Lock size={size} color={NEG}/>;
  return <Archive size={size} color={MUTED}/>;
}

/* Folder-card stats — computed from the same file data already on each
   cabinet, so nothing is added or lost, just summarized for display. */
function parseSizeMB(size?: string): number {
  const m = size?.match(/([\d.]+)\s*(KB|MB|GB)/i);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  const unit = m[2].toUpperCase();
  return unit === "GB" ? n * 1024 : unit === "KB" ? n / 1024 : n;
}

function formatMB(mb: number): string {
  if (mb <= 0) return "0 MB";
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/* Map a real vault_documents row (already loaded onto DemoContext.docs) onto the
   FolderFile shape the folder-contents UI renders, so uploaded files display
   identically to the static demo files already seeded per folder. */
function docToFolderFile(d: Doc): FolderFile {
  const type: FolderFile["type"] =
    d.type.includes("image") ? "image" :
    d.type.includes("video") ? "video" :
    d.type.includes("pdf") ? "pdf" :
    d.type.includes("doc") ? "doc" : "other";
  return { id: d.id, name: d.name, type, size: `${d.size} ${d.sizeUnit}`, modified: d.uploaded, filePath: d.filePath, subCategory: d.subCategory, sourceSection: d.linked ? (d.sourceSection ?? "Linked") : undefined };
}

/* The coarse type recorded for an upload (shown in the detail panel). */
function uploadType(f: File): string {
  return f.type.startsWith("image") ? "image" : f.type.startsWith("video") ? "video" : f.type.includes("pdf") ? "pdf"
    : /\.(docx?|rtf|odt)$/i.test(f.name) ? "doc" : "other";
}

function relativeTime(date?: Date): string {
  if (!date) return "—";
  const days = Math.floor((Date.now() - date.getTime()) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 14) return "1 week ago";
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 60) return "1 month ago";
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  const years = Math.floor(days / 365);
  return years === 1 ? "1 year ago" : `${years} years ago`;
}

/* Whisper-fine matte grain (data-URI so nothing loads over the network). */
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

/* All styling scoped under .fpd-cab so nothing else in the app is affected. */
const CAB_CSS = `
.fpd-cab{position:relative;min-height:100%;background:radial-gradient(1200px 460px at 60% -140px,rgba(91,110,225,0.10),transparent 70%);}
.fpd-cab *{box-sizing:border-box;}
.fpd-cab-grain{position:absolute;inset:0;z-index:0;pointer-events:none;opacity:.03;mix-blend-mode:overlay;background-image:${GRAIN};}
.fpd-cab .wrap{max-width:1320px;margin:0 auto;padding:24px 30px 42px;display:flex;flex-direction:column;gap:18px;position:relative;z-index:1;}

/* photo hero banner — same full-bleed treatment as the Dashboard's hero,
   tinted toward the brand palette via background-blend-mode so it reads as
   one system rather than a flat stock photo. Hover zooms the art only. */
.fpd-cab .hbanner{position:relative;overflow:hidden;border-radius:22px;min-height:220px;display:flex;align-items:stretch;background:#0A0F1A;border:1px solid rgba(255,255,255,0.06);isolation:isolate;flex-shrink:0;}
.fpd-cab .hbanner .art{position:absolute;inset:-6%;z-index:0;transition:transform .7s cubic-bezier(.16,1,.3,1);transform:scale(1);pointer-events:none;background-size:cover;background-position:center;background-blend-mode:color;}
.fpd-cab .hbanner:hover .art{transform:scale(1.08);}
.fpd-cab .hbanner .scrim{position:absolute;inset:0;z-index:1;background:linear-gradient(100deg,#070A12 0%,rgba(7,10,18,0.94) 32%,rgba(7,10,18,0.58) 60%,rgba(7,10,18,0.18) 100%);pointer-events:none;}
.fpd-cab .hbanner .hcontent{position:relative;z-index:2;padding:30px 34px;display:flex;flex-direction:column;justify-content:center;max-width:480px;}
.fpd-cab .hbanner .heyebrow{display:inline-flex;align-items:center;gap:8px;align-self:flex-start;padding:6px 13px;border-radius:99px;background:rgba(91,110,225,0.14);border:1px solid rgba(91,110,225,0.36);color:#AEB9F5;font-size:12.5px;font-weight:700;letter-spacing:0.13em;text-transform:uppercase;margin-bottom:14px;font-family:var(--font-mono);}
.fpd-cab .hbanner h1{font-family:var(--font-display);font-size:36.5px;font-weight:700;line-height:1.14;letter-spacing:-0.02em;margin:0 0 10px;color:${TEXT};}
.fpd-cab .hbanner h1 .accent{background:linear-gradient(90deg,${ACCENT2},${ACCENT});-webkit-background-clip:text;background-clip:text;color:transparent;}
.fpd-cab .hbanner p{color:${SOFT};font-size:17px;line-height:1.6;max-width:400px;margin:0 0 20px;}
.fpd-cab .hbanner .hactions{display:flex;gap:10px;flex-wrap:wrap;}
.fpd-cab .hbanner .hbtn{display:inline-flex;align-items:center;gap:8px;padding:11px 18px;border-radius:99px;font-size:15.5px;font-weight:700;cursor:pointer;font-family:var(--font-body);border:none;transition:transform .18s,filter .18s;}
.fpd-cab .hbanner .hbtn:hover{transform:translateY(-1px);}
.fpd-cab .hbanner .hbtn.primary{background:linear-gradient(180deg,#7E6BD8,${ACCENT});color:#fff;box-shadow:0 14px 30px -12px rgba(91,110,225,0.75),inset 0 1px 0 rgba(255,255,255,0.18);}
.fpd-cab .hbanner .hbtn.ghost{background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.16);color:#fff;}
.fpd-cab .hbanner .hbtn.ghost:hover{background:rgba(255,255,255,0.1);}
@media (max-width:640px){.fpd-cab .hbanner{min-height:auto;} .fpd-cab .hbanner .hcontent{padding:24px 22px;max-width:none;} .fpd-cab .hbanner h1{font-size:29px;}}

.fpd-cab .card{background:#101728;border:1px solid rgba(255,255,255,0.06);border-radius:22px;}
.fpd-cab .card.pad{padding:28px;}
.fpd-cab .sec-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;}
.fpd-cab .sec-title{font-size:17.5px;font-weight:600;color:${TEXT};display:flex;align-items:center;gap:9px;font-family:var(--font-display);letter-spacing:-0.01em;}
.fpd-cab .sec-title .tick{width:3px;height:14px;border-radius:2px;background:linear-gradient(180deg,${ACCENT2},${ACCENT});}
.fpd-cab .eyebrow{font-size:12.5px;font-weight:600;color:${MUTED};display:flex;align-items:center;gap:7px;}
.fpd-cab .crumb-btn{background:none;border:none;cursor:pointer;color:${MUTED};font-size:12.5px;font-weight:600;padding:0;}
.fpd-cab .crumb-btn:hover{color:#6FAE8B;}
.fpd-cab .crumb-cur{color:#6FAE8B;}

/* header */
.fpd-cab .pg-head{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap;}
.fpd-cab .pg-h1row{display:flex;align-items:flex-start;gap:12px;}
.fpd-cab .backbtn{width:34px;height:34px;border-radius:18px;flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;background:#0F1624;border:1px solid rgba(255,255,255,0.08);color:${SOFT};cursor:pointer;transition:border-color .18s,color .18s;margin-top:2px;}
.fpd-cab .backbtn:hover{border-color:rgba(91,110,225,0.4);color:#6FAE8B;}
.fpd-cab .pg-h1{font-size:30px;color:${TEXT};font-weight:600;margin:9px 0 5px;letter-spacing:-0.02em;font-family:var(--font-display);}
.fpd-cab .pg-sub{color:${MUTED};font-size:16px;max-width:620px;line-height:1.6;}
.fpd-cab .head-r{display:flex;align-items:center;gap:10px;flex-shrink:0;}
.fpd-cab .btn-primary{display:inline-flex;align-items:center;gap:8px;padding:10px 17px;border-radius:99px;background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;font-size:15.5px;font-weight:600;box-shadow:0 8px 20px -8px rgba(91,110,225,0.7),inset 0 1px 0 rgba(255,255,255,0.035);transition:filter .18s,transform .18s;border:none;cursor:pointer;font-family:var(--font-body);}
.fpd-cab .btn-primary:hover{filter:brightness(1.08);transform:translateY(-1px);}
.fpd-cab .btn-primary:disabled{opacity:.6;cursor:default;transform:none;}

/* segmented view toggle */
.fpd-cab .seg{display:flex;gap:3px;padding:3px;border-radius:18px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);flex-shrink:0;}
.fpd-cab .seg button{display:inline-flex;align-items:center;justify-content:center;width:30px;height:28px;border-radius:7px;color:${MUTED};background:none;border:none;cursor:pointer;transition:color .18s,background .18s;}
.fpd-cab .seg button.on{background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;box-shadow:0 6px 16px -8px rgba(91,110,225,0.8);}

/* search */
.fpd-cab .search{display:flex;align-items:center;gap:10px;padding:11px 16px;max-width:420px;}
.fpd-cab .search input{flex:1;background:transparent;border:none;outline:none;color:${TEXT};font-size:16px;font-family:var(--font-body);}
.fpd-cab .search input::placeholder{color:${FAINT};}
.fpd-cab .search .x{color:${MUTED};cursor:pointer;display:flex;background:none;border:none;}

/* KPI cards — same "At a Glance" language as the redesigned dashboard/calendar:
   separate flat cards with a gradient icon chip, not a single divided strip. */
.fpd-cab .kpi-stack{display:grid;grid-template-columns:1fr 1fr;gap:14px;}
.fpd-cab .kpi-mini{display:flex;align-items:flex-start;gap:14px;padding:20px 18px;border-radius:18px;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.06);transition:background .15s,border-color .15s,transform .15s;}
.fpd-cab .kpi-mini:hover{background:#101728;border-color:rgba(255,255,255,0.13);transform:translateY(-1px);}
.fpd-cab .kpi-mini-ico{width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;flex-shrink:0;box-shadow:inset 0 1px 0 rgba(255,255,255,0.08);}
.fpd-cab .kpi-mini-txt{flex:1;min-width:0;}
.fpd-cab .kpi-mini-val{font-family:var(--font-display);font-size:27.5px;font-weight:700;color:${TEXT};line-height:1.15;letter-spacing:-0.01em;font-variant-numeric:tabular-nums;}
.fpd-cab .kpi-mini-lbl{font-size:14.5px;color:${MUTED};margin-top:4px;}
.fpd-cab .kpi-mini-sub{font-size:14px;color:${SOFT};margin-top:5px;display:flex;align-items:center;gap:6px;}
.fpd-cab .kpi-mini-sub .dt{width:5px;height:5px;border-radius:50%;flex-shrink:0;}
@media (max-width:430px){.fpd-cab .kpi-stack{grid-template-columns:1fr;}}

/* drop zone */
.fpd-cab .drop{display:flex;align-items:center;gap:12px;padding:14px 18px;border-radius:16px;border:1.5px dashed rgba(255,255,255,0.14);background:rgba(255,255,255,0.012);cursor:pointer;transition:border-color .18s,background .18s;}
.fpd-cab .drop.on{border-color:rgba(91,110,225,0.5);background:rgba(91,110,225,0.06);}
.fpd-cab .drop .dtxt{font-size:16px;color:${MUTED};}
.fpd-cab .drop.on .dtxt{color:#6FAE8B;}
.fpd-cab .drop .dtag{margin-left:auto;font-family:var(--font-mono);font-size:12.5px;letter-spacing:0.06em;color:#6FAE8B;padding:4px 9px;border-radius:7px;background:rgba(91,110,225,0.12);flex-shrink:0;}

/* chips (sub-folders) */
.fpd-cab .chiprow{display:flex;flex-wrap:wrap;gap:8px;}
.fpd-cab .chip{display:inline-flex;align-items:center;gap:7px;padding:8px 13px;border-radius:99px;font-size:15.5px;font-weight:500;color:${SOFT};background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.08);cursor:pointer;font-family:var(--font-body);transition:border-color .16s,background .16s;}
.fpd-cab .chip:hover{border-color:rgba(91,110,225,0.32);background:rgba(91,110,225,0.06);}
.fpd-cab .chip.dash{border-style:dashed;color:${MUTED};}
.fpd-cab .chip.on{border-color:rgba(91,110,225,0.55);background:rgba(91,110,225,0.14);color:${TEXT};}
.fpd-cab .chip .ccount{font-family:var(--font-mono);font-size:12px;color:${MUTED};}
.fpd-cab .chip.danger:hover{border-color:rgba(208,107,107,0.45);background:rgba(208,107,107,0.08);color:#F0A9A9;}
.fpd-cab .btn-ghost{display:inline-flex;align-items:center;gap:7px;padding:9px 14px;border-radius:99px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);color:${SOFT};font-size:15px;font-weight:600;cursor:pointer;font-family:var(--font-body);transition:border-color .18s,color .18s;}
.fpd-cab .btn-ghost:hover{border-color:rgba(91,110,225,0.4);color:${TEXT};}
.fpd-cab .btn-ghost.danger:hover{border-color:rgba(208,107,107,0.45);color:#F0A9A9;}

/* folder dialog — same look as the Reminders modals */
.fpd-cab .backdrop{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(5,8,14,0.75);backdrop-filter:blur(8px);}
.fpd-cab .modal{width:100%;max-width:380px;padding:24px;}
.fpd-cab .modal-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:18px;}
.fpd-cab .modal-head h3{font-family:var(--font-display);font-size:20px;color:${TEXT};font-weight:600;margin:0;}
.fpd-cab .modal-head button{background:none;border:none;color:${MUTED};cursor:pointer;display:flex;}
.fpd-cab .field{margin-bottom:12px;}
.fpd-cab .field label{display:block;margin-bottom:6px;font-size:12px;font-weight:600;color:${MUTED};}
.fpd-cab .field input{width:100%;padding:11px 13px;border-radius:18px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);color:${TEXT};font-size:16px;outline:none;font-family:var(--font-body);transition:border-color .18s,box-shadow .18s;}
.fpd-cab .field input::placeholder{color:${FAINT};}
.fpd-cab .field input:focus{border-color:rgba(91,110,225,0.5);box-shadow:0 0 0 3px rgba(91,110,225,0.12);}
.fpd-cab .modal-acts{display:flex;gap:10px;margin-top:6px;}
.fpd-cab .modal-acts .save{flex:1;padding:11px;border-radius:18px;font-size:16px;font-weight:600;border:none;cursor:pointer;background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;font-family:var(--font-body);transition:filter .18s;}
.fpd-cab .modal-acts .save:hover{filter:brightness(1.08);}
.fpd-cab .modal-acts .save:disabled{opacity:.6;cursor:default;}
.fpd-cab .modal-acts .cancel{padding:11px 16px;border-radius:18px;font-size:16px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);color:${MUTED};cursor:pointer;font-family:var(--font-body);}

/* ── Flat folder card grid (matches the reference layout: icon swatch,
   title, "N files · size" meta, description, then a divider footer with
   relative timestamp + Open link) — replaces the old accordion drawers. */
.fpd-cab .fc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(276px,1fr));gap:16px;}
.fpd-cab .fc-card{position:relative;overflow:hidden;text-align:left;width:100%;padding:22px 22px 18px;border-radius:18px;background:linear-gradient(180deg,#0D1421 0%,#0A0F1A 100%);border:1px solid rgba(255,255,255,0.08);display:flex;flex-direction:column;gap:14px;min-height:172px;cursor:pointer;transition:transform .18s ease,border-color .18s ease,box-shadow .18s ease;font-family:var(--font-body);}
.fpd-cab .fc-card:hover{transform:translateY(-2px);border-color:rgba(255,255,255,0.18);box-shadow:0 14px 24px -18px rgba(0,0,0,.7);}
.fpd-cab .fc-topbar{position:absolute;top:0;left:0;right:0;height:3px;}
.fpd-cab .fc-head{display:flex;align-items:flex-start;gap:13px;}
.fpd-cab .fc-ico{width:44px;height:44px;border-radius:13px;display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;}
.fpd-cab .fc-headtxt{min-width:0;}
.fpd-cab .fc-title{font-family:var(--font-display);font-size:17px;font-weight:600;line-height:1.3;color:${TEXT};}
.fpd-cab .fc-meta{font-size:13px;color:${MUTED};margin-top:2px;}
.fpd-cab .fc-desc{font-size:14.5px;color:${SOFT};line-height:1.5;flex:1;}
.fpd-cab .fc-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:13px;border-top:1px solid rgba(255,255,255,0.09);}
.fpd-cab .fc-updated{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:${FAINT};}
.fpd-cab .fc-open{display:inline-flex;align-items:center;gap:3px;font-size:13.5px;font-weight:600;color:#6FAE8B;opacity:0;transition:opacity .15s;}
.fpd-cab .fc-card:hover .fc-open{opacity:1;}
.fpd-cab .fc-pin{font-weight:700;font-size:11.5px;letter-spacing:0.04em;padding:3px 8px;border-radius:6px;background:rgba(208,107,107,0.14);color:#F0A9A9;border:1px solid rgba(208,107,107,0.32);}
.fpd-cab .frow{display:flex;align-items:center;gap:14px;padding:13px 16px;border-radius:16px;background:rgba(255,255,255,0.018);border:1px solid rgba(255,255,255,0.08);cursor:pointer;text-align:left;width:100%;transition:border-color .16s,background .16s;font-family:var(--font-body);}
.fpd-cab .frow:hover{border-color:rgba(91,110,225,0.28);background:rgba(91,110,225,0.05);}
.fpd-cab .frow .femoji2{font-size:25px;flex-shrink:0;}
.fpd-cab .frow .rtitle{color:${TEXT};font-size:17px;font-weight:600;}
.fpd-cab .frow .rdesc{color:${MUTED};font-size:14.5px;margin-top:1px;}
.fpd-cab .frow .rcount{font-family:var(--font-mono);font-size:13.5px;padding:4px 9px;border-radius:7px;flex-shrink:0;}

.fpd-cab .newtile{border-radius:22px;border:1.5px dashed rgba(255,255,255,0.14);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:150px;color:${MUTED};cursor:pointer;transition:border-color .18s,color .18s;background:rgba(255,255,255,0.008);font-family:var(--font-body);}
.fpd-cab .newtile:hover{border-color:rgba(91,110,225,0.4);color:#6FAE8B;}

/* files */
.fpd-cab .filegrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(156px,1fr));gap:12px;}
.fpd-cab .filecard{border-radius:18px;overflow:hidden;background:linear-gradient(180deg,#0D1421 0%,#0A0F1A 100%);border:1px solid rgba(255,255,255,0.08);cursor:pointer;transition:border-color .16s;}
.fpd-cab .filecard.sel{border-color:${ACCENT2};box-shadow:0 0 0 1px rgba(91,167,214,0.4);}
.fpd-cab .filecard .thumb{height:92px;display:flex;align-items:center;justify-content:center;position:relative;background:#0F1624;}
.fpd-cab .filecard .thumb img{width:100%;height:100%;object-fit:cover;}
.fpd-cab .filecard .badge{position:absolute;top:7px;right:7px;width:20px;height:20px;border-radius:6px;display:flex;align-items:center;justify-content:center;}
.fpd-cab .filecard .fbody{padding:11px 12px;}
.fpd-cab .filecard .fname{color:${TEXT};font-size:15px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:3px;}
.fpd-cab .filecard .fmeta{color:${MUTED};font-family:var(--font-mono);font-size:12px;}

.fpd-cab .filerow{display:flex;align-items:center;gap:14px;padding:11px 14px;border-radius:16px;background:rgba(255,255,255,0.018);border:1px solid rgba(255,255,255,0.08);cursor:pointer;transition:border-color .16s;}
.fpd-cab .filerow.sel{border-color:${ACCENT2};}
.fpd-cab .filerow .ftico{width:34px;height:34px;border-radius:99px;flex-shrink:0;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#0F1624;border:1px solid rgba(255,255,255,0.08);}
.fpd-cab .filerow .ftico img{width:34px;height:34px;object-fit:cover;}
.fpd-cab .filerow .fname{color:${TEXT};font-size:16px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.fpd-cab .filerow .fmeta{color:${MUTED};font-family:var(--font-mono);font-size:14px;}
.fpd-cab .filerow .synced{padding:2px 7px;border-radius:6px;font-size:12.5px;background:rgba(91,110,225,0.10);color:#6FAE8B;display:inline-flex;align-items:center;gap:4px;}
.fpd-cab .filerow .fdate{color:${MUTED};font-size:14px;flex-shrink:0;}
.fpd-cab .filerow .facts{display:flex;gap:2px;flex-shrink:0;}
.fpd-cab .filerow .facts button{color:${MUTED};padding:5px;background:none;border:none;cursor:pointer;transition:color .16s;display:flex;}
.fpd-cab .filerow .facts button:hover{color:#6FAE8B;}
.fpd-cab .filerow .facts button.del:hover{color:${NEG};}

.fpd-cab .uploadtile{border-radius:18px;border:1.5px dashed rgba(255,255,255,0.14);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;cursor:pointer;color:${MUTED};background:rgba(255,255,255,0.008);transition:border-color .18s,color .18s;}
.fpd-cab .uploadtile.on{border-color:rgba(91,110,225,0.5);background:rgba(91,110,225,0.06);color:#6FAE8B;}
.fpd-cab .uploadtile:hover{border-color:rgba(91,110,225,0.4);color:#6FAE8B;}

/* detail panel */
.fpd-cab .detail{position:fixed;bottom:172px;right:24px;width:290px;z-index:40;padding:18px;max-height:calc(100vh - 200px);overflow-y:auto;}
.fpd-cab .detail img{width:100%;height:110px;object-fit:cover;border-radius:18px;margin-bottom:12px;}
.fpd-cab .detail .dhead{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;gap:10px;}
.fpd-cab .detail .dname{color:${TEXT};font-size:16px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.fpd-cab .detail .dclose{color:${MUTED};background:none;border:none;cursor:pointer;flex-shrink:0;display:flex;}
.fpd-cab .detail .drow{display:flex;justify-content:space-between;padding:7px 0;border-top:1px solid rgba(255,255,255,0.08);font-size:15px;}
.fpd-cab .detail .drow:first-of-type{border-top:none;}
.fpd-cab .detail .dk{color:${MUTED};}
.fpd-cab .detail .dv{color:${TEXT};font-weight:500;}
.fpd-cab .detail .dbtns{display:flex;gap:8px;margin-top:14px;}
.fpd-cab .detail .dbtn{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:9px;border-radius:99px;font-size:15px;font-weight:600;cursor:pointer;border:none;font-family:var(--font-body);}
.fpd-cab .detail .dbtn.ghost{background:#0F1624;border:1px solid rgba(255,255,255,0.08);color:#6FAE8B;}
.fpd-cab .detail .dbtn.solid{background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;}
.fpd-cab .detail .dbtns + .dbtns{margin-top:8px;}
.fpd-cab .detail .dbtn.neutral{color:${SOFT};}
.fpd-cab .detail .dbtn.danger{color:#F08A8A;border-color:rgba(208,107,107,0.35);}
.fpd-cab .detail .dbtn:disabled{opacity:.6;cursor:default;}
.fpd-cab .filecard .cdel{position:absolute;top:7px;left:7px;width:26px;height:26px;border-radius:8px;display:flex;align-items:center;justify-content:center;background:rgba(10,15,26,0.72);border:1px solid rgba(255,255,255,0.1);color:${MUTED};cursor:pointer;transition:color .16s,border-color .16s;}
.fpd-cab .filecard .cdel:hover{color:${NEG};border-color:rgba(208,107,107,0.45);}

/* empty */
.fpd-cab .empty{display:flex;flex-direction:column;align-items:center;text-align:center;padding:34px 12px;}
.fpd-cab .empty .ei{width:46px;height:46px;border-radius:16px;background:rgba(91,110,225,0.08);border:1px solid rgba(91,110,225,0.2);display:flex;align-items:center;justify-content:center;color:#6FAE8B;margin-bottom:12px;}
.fpd-cab .empty .et{color:${SOFT};font-size:16px;font-weight:600;font-family:var(--font-display);}

@media (max-width:640px){.fpd-cab .filegrid{grid-template-columns:repeat(2,1fr);}}
`;

export function DigitalFileCabinet() {
  const { continuationFee } = usePlatform();
  const feeText = `$${continuationFee.amount % 1 === 0 ? continuationFee.amount : continuationFee.amount.toFixed(2)}`;
  const {
    continuationFeePaid, docs, addDoc, deleteDoc,
    folders, addFolder, renameFolder, deleteFolder, pendingFolderId, setPendingFolderId,
  } = useDemo();
  // Built-in folders first, then the account's own top-level folders.
  const allCabinets = useMemo(() => [
    ...themedCabinets,
    ...folders.filter(f => !f.parentId && !f.parentCategory).map(folderToCabinet),
  ], [folders]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [currentSub, setCurrentSub] = useState<string | null>(null);
  const [dialog, setDialog] = useState<FolderDialog | null>(null);
  const [secretOpen, setSecretOpen] = useState(false);
  // Derived, so a rename shows straight away and a deleted folder closes itself.
  const current = allCabinets.find(c => c.id === currentId) ?? null;
  const setCurrent = (c: Cabinet | null) => { setCurrentId(c?.id ?? null); setCurrentSub(null); };
  const [view, setView]       = useState<"grid"|"list">("grid");
  const [search, setSearch]   = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selected, setSelected] = useState<FolderFile | null>(null);
  const [previewing, setPreviewing] = useState<FolderFile | null>(null);
  // The file a "Replace" pick will stand in for.
  const [replacing, setReplacing] = useState<FolderFile | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const drawersRef = useRef<HTMLDivElement>(null);

  // Another page (Calendar, Secret Vault links) hands over a folder to open.
  useEffect(() => {
    if (pendingFolderId === "secret") {
      setSecretOpen(true);
      setPendingFolderId(null);
    } else if (pendingFolderId && allCabinets.some(c => c.id === pendingFolderId)) {
      setCurrentId(pendingFolderId); setCurrentSub(null); setSearch(""); setSelected(null);
      setPendingFolderId(null);
    }
  }, [pendingFolderId, allCabinets, setPendingFolderId]);

  const matchesSearch = useCallback((c: Cabinet) =>
    c.label.toLowerCase().includes(search.toLowerCase()) || c.description.toLowerCase().includes(search.toLowerCase()),
  [search]);

  // Real uploads are stored in vault_documents (via DemoContext.docs/addDoc), keyed by the
  // static folder id as `category` — or, for a custom folder, by its row id as `folder_id`
  // (category "custom"). That's how "current files" for a folder are filtered below.
  const docsForFolder = useCallback((folderId: string) =>
    docs.filter(d => d.folderId ? d.folderId === folderId : d.category === folderId).map(docToFolderFile),
  [docs]);

  const doUpload = useCallback(async (folderId: string, files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;

    // Ask before uploading: the plan's storage, the overage limit and a
    // declined overage payment all decide (migration 040). The database
    // refuses the row anyway if this check can't run.
    const total = Array.from(files).reduce((s, f) => s + f.size, 0);
    const quota = await checkUpload(total);
    if (quota && !quota.allowed) { showQuotaRefusal(quota.reason); return; }

    const isCustom = folders.some(x => x.id === folderId);
    setUploading(true);
    await Promise.all(Array.from(files).map(f => addDoc({
      name: f.name,
      category: isCustom ? "custom" : folderId,
      folderId: isCustom ? folderId : undefined,
      // Uploading with a sub-folder open files the document into that set.
      subCategory: currentSub ?? undefined,
      size: Number((f.size/1024/1024).toFixed(1)),
      sizeUnit: "MB",
      type: uploadType(f),
      // Nobody has reviewed it and the browser doesn't encrypt it (Storage
      // encrypts at rest), so don't record either as if it had happened.
      status: "pending",
      encrypted: false,
    }, f))).finally(() => setUploading(false));
  }, [addDoc, folders, currentSub]);

  // Preview opens the file in a window inside the vault (FilePreviewModal).
  // It used to open the signed link in a new tab, which downloads anything
  // the browser can't show itself — every Word document, for one.
  const previewFile = useCallback((file: FolderFile) => {
    if (!file.filePath) { toast.error(`No stored file for "${file.name}" — nothing to preview.`); return; }
    setPreviewing(file);
  }, []);

  // Delete: one place for the grid card, the list row and the detail panel.
  // An attachment filed here from another section only loses its cabinet
  // entry; the record it belongs to keeps the file (DemoContext.deleteDoc).
  const removeFile = useCallback(async (file: FolderFile) => {
    if (!docs.some(d => d.id === file.id)) { toast.error(`"${file.name}" can't be deleted here.`); return; }
    const question = file.sourceSection
      ? `Remove "${file.name}" from the File Cabinet?\n\nIt stays attached in ${file.sourceSection}.`
      : `Delete "${file.name}"?\n\nThis permanently removes the file from your vault.`;
    if (!window.confirm(question)) return;
    await deleteDoc(file.id);
    setSelected(s => s?.id === file.id ? null : s);
    setPreviewing(p => p?.id === file.id ? null : p);
  }, [docs, deleteDoc]);

  // Replace: upload the new version into the same folder and set, and only
  // once it is safely stored, delete the old one — a failed upload keeps it.
  const askReplace = (file: FolderFile) => {
    if (file.sourceSection || !docs.some(d => d.id === file.id)) {
      toast.error(file.sourceSection ? `Replace this file in ${file.sourceSection}, where it is attached.` : `"${file.name}" can't be replaced here.`);
      return;
    }
    setReplacing(file);
    replaceRef.current?.click();
  };
  const doReplace = async (picked: File | undefined) => {
    const old = replacing && docs.find(d => d.id === replacing.id);
    setReplacing(null);
    if (!picked || !old) return;
    const quota = await checkUpload(picked.size);
    if (quota && !quota.allowed) { showQuotaRefusal(quota.reason); return; }
    setUploading(true);
    try {
      const stored = await addDoc({
        name: picked.name, category: old.category, folderId: old.folderId, subCategory: old.subCategory,
        size: Number((picked.size/1024/1024).toFixed(1)), sizeUnit: "MB", type: uploadType(picked),
        status: "pending", encrypted: false,
      }, picked);
      if (!stored) return;
      // deleteDoc reports its own result ("permanently deleted" or the error).
      await deleteDoc(old.id);
      setSelected(null);
    } finally { setUploading(false); }
  };

  const downloadFile = useCallback(async (file: FolderFile) => {
    if (!file.filePath) { toast.error(`No stored file for "${file.name}" — nothing to download.`); return; }
    try {
      const url = await db.signVaultDocumentForDownload(file.filePath, file.name);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      toast.error(`Could not download "${file.name}"`);
    }
  }, []);

  const openFolder = (c: Cabinet) => {
    // The Secret Vault opens its own PIN-protected panel; its documents are
    // only ever served by the server (migration 049).
    if (c.id === "secret") { setSecretOpen(true); return; }
    setCurrent(c); setSearch(""); setSelected(null);
  };

  // Sub-folders of the open folder: the built-in ones plus any the user made.
  const subFolderRows = current
    ? folders.filter(f => current.custom ? f.parentId === current.id : f.parentCategory === current.id)
    : [];
  const subFolders: { name: string; row?: VaultFolder }[] = current?.subFolders
    ? [...current.subFolders.map(name => ({ name })), ...subFolderRows.map(row => ({ name: row.name, row }))]
    : [];
  const selectedSubRow = subFolderRows.find(r => r.name === currentSub);

  const saveDialog = async (name: string, desc: string) => {
    if (!dialog) return;
    if (dialog.mode === "rename") {
      const wasSub = currentSub === dialog.folder.name;
      await renameFolder(dialog.folder.id, name);
      if (wasSub) setCurrentSub(name.trim());
      setDialog(null);
      return;
    }
    if (dialog.mode === "sub") {
      const parent = dialog.parent;
      if (parent.subFolders?.some(n => n.toLowerCase() === name.trim().toLowerCase())) {
        toast.error(`"${name.trim()}" already exists in ${parent.label}`); return;
      }
      const made = await addFolder({
        name, color: parent.color,
        parentId: parent.custom ? parent.id : null,
        parentCategory: parent.custom ? null : parent.id,
      });
      if (made) { setCurrentSub(made.name); setDialog(null); }
      return;
    }
    const made = await addFolder({ name, description: desc, color: RAMP[folders.length % RAMP.length] });
    if (made) { setDialog(null); setCurrentId(made.id); setCurrentSub(null); setSearch(""); setSelected(null); }
  };

  const removeFolder = async (f: VaultFolder) => {
    const isSub = !!(f.parentId || f.parentCategory);
    if (!window.confirm(`Delete "${f.name}"${isSub ? "" : " and its sub-folders"}?`)) return;
    if (await deleteFolder(f.id) && currentSub === f.name) setCurrentSub(null);
  };

  const folderCount = (folder: Cabinet) =>
    folder.files.length + docsForFolder(folder.id).length;

  // Card-grid stats — size total & most-recent-activity, derived from the same
  // files and uploaded docs as folderCount, nothing added or removed.
  const folderStats = (folder: Cabinet) => {
    const sizes: (string | undefined)[] = [
      ...folder.files.map(f => f.size),
      ...docsForFolder(folder.id).map(f => f.size),
    ];
    const dateStrs: (string | undefined)[] = [
      ...folder.files.map(f => f.modified),
      ...docsForFolder(folder.id).map(f => f.modified),
    ];
    const totalMB = sizes.reduce((s, sz) => s + parseSizeMB(sz), 0);
    const dates = dateStrs.map(s => (s ? new Date(s) : undefined)).filter((d): d is Date => !!d && !isNaN(d.getTime()));
    const latest = dates.length ? new Date(Math.max(...dates.map(d => d.getTime()))) : undefined;
    return { sizeLabel: formatMB(totalMB), updated: relativeTime(latest) };
  };

  const currentFiles = current ? [...current.files, ...docsForFolder(current.id)] : [];
  const filteredFiles = currentFiles.filter(f =>
    f.name.toLowerCase().includes(search.toLowerCase()) && (!currentSub || f.subCategory === currentSub));
  const subCount = (name: string) => currentFiles.filter(f => f.subCategory === name).length;

  const totalFiles = allCabinets.reduce((s,c) => s + c.files.length + docsForFolder(c.id).length, 0);
  // Folders holding at least one locked document (plus the PIN-locked Secret Vault).
  const protectedCount = allCabinets.filter(c => c.id === "secret" || docsForFolder(c.id).some(f => f.locked)).length;

  const kpis = [
    { label: "Folders", value: String(allCabinets.length), sub: "Categorized & organized", icon: <FolderOpen size={16}/>, dot: ACCENT2, tone: "sky" },
    { label: "Total Files", value: String(totalFiles), sub: "Across every folder", icon: <FileText size={16}/>, dot: ACCENT, tone: "violet" },
    { label: "Protected Vaults", value: String(protectedCount), sub: "Locked or PIN-gated", icon: <Lock size={16}/>, dot: NEG, tone: "critical" },
    { label: "Encryption", value: "AES-256", icon: <Shield size={16}/>, sub: "Encrypted at rest", dot: POS, tone: "good" },
  ];

  return (
    <div className="fpd-cab">
      <style dangerouslySetInnerHTML={{ __html: CAB_CSS }} />
      <div className="fpd-cab-grain" />

      <div className="wrap">
        {/* ── Hero banner (root view only) ── */}
        {!current && (
          <div className="hbanner">
            <div className="art" style={{ backgroundImage: `linear-gradient(160deg, rgba(91,110,225,0.38), rgba(91,167,214,0.2)), url(${heroCabinetPhoto})` }} />
            <div className="scrim" />
            <div className="hcontent">
              <span className="heyebrow">Everything, Filed & Protected</span>
              <h1>Your records, <span className="accent">organized and encrypted.</span></h1>
              <p>Legal, financial, medical and personal documents — sorted into folders and stored in private storage encrypted at rest with AES-256.</p>
              <div className="hactions">
                <button className="hbtn primary" onClick={() => drawersRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
                  <FolderOpen size={15}/> Browse Folders
                </button>
                <button className="hbtn ghost" onClick={() => searchRef.current?.focus()}>
                  <Search size={15}/> Search Documents
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Header ── */}
        <div className="pg-head">
          <div className="pg-h1row">
            {current && (
              <button className="backbtn" onClick={() => { setCurrent(null); setSearch(""); setSelected(null); }} title="Back to File Cabinet">
                <ArrowLeft size={15}/>
              </button>
            )}
            <div style={{ minWidth: 0 }}>
              <div className="eyebrow">
                {current ? (
                  <>
                    <button className="crumb-btn" onClick={() => { setCurrent(null); setSearch(""); setSelected(null); }}>File Cabinet</button>
                    <ChevronRight size={11}/>
                    <span className="crumb-cur">{current.emoji} {current.label}</span>
                  </>
                ) : (
                  <><Archive size={12}/> Digital File Cabinet · AES-256 Encrypted</>
                )}
              </div>
              <h1 className="pg-h1">{current ? current.label : "Digital File Cabinet"}</h1>
              <div className="pg-sub">
                {current ? current.description : `${allCabinets.length} folders · ${totalFiles} file${totalFiles === 1 ? "" : "s"}, stored encrypted at rest.`}
              </div>
            </div>
          </div>
          <div className="head-r">
            {current?.custom && (() => {
              const row = folders.find(f => f.id === current.id);
              return row && (
                <>
                  <button className="btn-ghost" onClick={() => setDialog({ mode: "rename", folder: row })} title="Rename folder"><Pencil size={13}/> Rename</button>
                  <button className="btn-ghost danger" onClick={() => void removeFolder(row)} title="Delete this folder"><Trash2 size={13}/> Delete</button>
                </>
              );
            })()}
            <div className="seg">
              <button className={view==="grid" ? "on" : ""} onClick={() => setView("grid")} title="Grid view"><Grid size={13}/></button>
              <button className={view==="list" ? "on" : ""} onClick={() => setView("list")} title="List view"><List size={13}/></button>
            </div>
            {current && (
              <>
                <input ref={fileRef} type="file" className="hidden" multiple accept={current.acceptedTypes} onChange={e => doUpload(current.id, e.target.files)}/>
                <ScanButton
                  folder={current.id}
                  onUpload={doc => { void doUpload(current.id, [doc.file]); }}
                  size="md"
                  label="Scan"
                />
                <button className="btn-primary" disabled={uploading} onClick={() => fileRef.current?.click()}>
                  <Upload size={14}/> {uploading ? "Uploading..." : "Upload Files"}
                </button>
              </>
            )}
          </div>
        </div>

        {/* ── Search ── */}
        <div className="card search">
          <Search size={13} color={MUTED}/>
          <input ref={searchRef} value={search} onChange={e => setSearch(e.target.value)}
            placeholder={current ? `Search in ${current.label}...` : "Search all folders..."}/>
          {search && <button className="x" onClick={() => setSearch("")}><X size={13}/></button>}
        </div>

        {/* ── Drop zone (inside a folder) ── */}
        {current && (
          <div
            onDragOver={e => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={e => { e.preventDefault(); setDragging(false); doUpload(current.id, e.dataTransfer.files); }}
            className={`drop ${dragging ? "on" : ""}`}
            onClick={() => fileRef.current?.click()}>
            <Upload size={16} color={dragging ? ACCENT2 : MUTED}/>
            <span className="dtxt">
              {uploading ? "Encrypting and uploading..." : dragging ? "Drop files here" : `Drag & drop ${current.acceptedTypes.includes("image") ? "documents, images or videos" : "files"} here, or click to browse`}
            </span>
            <span className="dtag">
              {current.acceptedTypes.includes("image/*") && current.acceptedTypes.includes("video/*") ? "PDF · IMG · VIDEO" :
               current.acceptedTypes.includes("image/*") ? "PDF · IMG" :
               current.acceptedTypes.includes("video/*") ? "VIDEO" : "PDF · DOC"}
            </span>
          </div>
        )}

        {/* ── Sub-folders strip (inside a folder) ── */}
        {current?.subFolders && (
          <div className="chiprow">
            <button className={`chip ${currentSub === null ? "on" : ""}`} onClick={() => { setCurrentSub(null); setSelected(null); }}>
              <FolderOpen size={13} color={current.color}/> All <span className="ccount">{currentFiles.length}</span>
            </button>
            {subFolders.map(sf => (
              <button key={sf.row?.id ?? sf.name} className={`chip ${currentSub === sf.name ? "on" : ""}`}
                onClick={() => { setCurrentSub(currentSub === sf.name ? null : sf.name); setSelected(null); }}>
                <Folder size={13} color={current.color} fill={`${current.color}22`}/> {sf.name}
                <span className="ccount">{subCount(sf.name)}</span>
              </button>
            ))}
            <button className="chip dash" onClick={() => setDialog({ mode: "sub", parent: current })}>
              <Plus size={13}/> New Sub-folder
            </button>
            {selectedSubRow && (
              <>
                <button className="chip" onClick={() => setDialog({ mode: "rename", folder: selectedSubRow })} title="Rename sub-folder">
                  <Pencil size={13}/> Rename
                </button>
                <button className="chip danger" onClick={() => void removeFolder(selectedSubRow)} title="Delete sub-folder">
                  <Trash2 size={13}/> Delete
                </button>
              </>
            )}
          </div>
        )}

        {/* ── KPI cards (root only) ── */}
        {!current && (
          <div className="kpi-stack">
            {kpis.map(k => {
              const tone = KPI_TONES[k.tone] ?? KPI_TONES.sky;
              return (
                <div key={k.label} className="kpi-mini">
                  <span className="kpi-mini-ico" style={{ background: tone.bg, color: tone.fg }}>{k.icon}</span>
                  <div className="kpi-mini-txt">
                    <div className="kpi-mini-val">{k.value}</div>
                    <div className="kpi-mini-lbl">{k.label}</div>
                    <div className="kpi-mini-sub"><span className="dt" style={{ background: k.dot }} />{k.sub}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── FOLDER GRID (root only) — flat card grid, one per category ── */}
        {!current && (() => {
          const visible = allCabinets.filter(matchesSearch);
          if (search && visible.length === 0) {
            return (
              <div className="card pad empty">
                <div className="ei"><Search size={20}/></div>
                <div className="et">No folders match "{search}"</div>
              </div>
            );
          }
          return view === "grid" ? (
            <div className="fc-grid" ref={drawersRef}>
              {visible.map(folder => {
                const count = folderCount(folder);
                const isLocked = folder.id === "secret";
                const restricted = !isLocked && folder.files.some(f => f.locked);
                const stats = folderStats(folder);
                return (
                  <button key={folder.id} onClick={() => openFolder(folder)} className="fc-card">
                    <span className="fc-topbar" style={{ background: `linear-gradient(90deg, ${folder.color}, ${folder.color}66)` }}/>
                    <div className="fc-head">
                      <span className="fc-ico" style={{ background:`${folder.color}22`, color: folder.color }}>{folder.emoji}</span>
                      <div className="fc-headtxt">
                        <div className="fc-title">{folder.label}</div>
                        <div className="fc-meta">
                          {restricted && <Lock size={11} style={{ marginRight:4, verticalAlign:-1 }}/>}
                          {count} file{count===1?"":"s"} · {stats.sizeLabel}
                        </div>
                      </div>
                    </div>
                    <div className="fc-desc">{folder.description}</div>
                    <div className="fc-foot">
                      {isLocked ? (
                        <span className="fc-pin">PIN REQUIRED</span>
                      ) : (
                        <span className="fc-updated"><Clock size={11}/> Updated {stats.updated}</span>
                      )}
                      <span className="fc-open">Open <ChevronRight size={12}/></span>
                    </div>
                  </button>
                );
              })}
              <button className="newtile" onClick={() => setDialog({ mode: "folder" })}>
                <Plus size={20}/> <span style={{ fontSize:15 }}>New Custom Folder</span>
              </button>
            </div>
          ) : (
            <div style={{ display:"flex", flexDirection:"column", gap:8 }} ref={drawersRef}>
              {visible.map(folder => {
                const count = folderCount(folder);
                const isLocked = folder.id === "secret";
                return (
                  <button key={folder.id} onClick={() => openFolder(folder)} className="frow">
                    <div className="femoji2">{folder.emoji}</div>
                    <div style={{ flex:1, minWidth:0 }}>
                      <div className="rtitle">{folder.label}</div>
                      <div className="rdesc">{folder.description}</div>
                    </div>
                    <span className="rcount" style={{ background:`${folder.color}29`, color: folder.color }}>{isLocked ? "🔒" : `${count} files`}</span>
                    <ChevronRight size={14} color={MUTED}/>
                  </button>
                );
              })}
              <button className="newtile" style={{ minHeight:56, flexDirection:"row" }} onClick={() => setDialog({ mode: "folder" })}>
                <Plus size={16}/> <span style={{ fontSize:16 }}>New Custom Folder</span>
              </button>
            </div>
          );
        })()}

        {/* ── FOLDER CONTENTS ── */}
        {current && (
          view === "grid" ? (
            <div className="filegrid">
              {filteredFiles.map(file => (
                <div key={file.id} className={`filecard ${selected?.id===file.id ? "sel" : ""}`}
                  onClick={() => setSelected(selected?.id===file.id ? null : file)}>
                  <div className="thumb">
                    {file.thumbnail
                      ? <img src={file.thumbnail} alt={file.name}/>
                      : getIcon(file.type, current.color, 30)}
                    {file.locked && <div className="badge" style={{ background:"rgba(208,107,107,0.16)" }}><Lock size={11} color={NEG}/></div>}
                    {file.starred && !file.locked && <Star size={13} fill="#D9A55E" color="#D9A55E" style={{ position:"absolute", top:8, right:8 }}/>}
                    <button className="cdel" title={`Delete ${file.name}`} aria-label={`Delete ${file.name}`}
                      onClick={e => { e.stopPropagation(); void removeFile(file); }}><Trash2 size={13}/></button>
                  </div>
                  <div className="fbody">
                    <div translate="no" className="fname">{file.name}</div>
                    <div className="fmeta">{file.count?`${file.count} files`:file.size} · {file.modified}</div>
                  </div>
                </div>
              ))}
              <div
                onDragOver={e=>{e.preventDefault();setDragging(true);}}
                onDragLeave={()=>setDragging(false)}
                onDrop={e=>{e.preventDefault();setDragging(false);doUpload(current.id,e.dataTransfer.files);}}
                onClick={() => fileRef.current?.click()}
                className={`uploadtile ${dragging ? "on" : ""}`} style={{ minHeight:140 }}>
                <Upload size={20}/>
                <span style={{ fontSize:15 }}>Upload or drop files</span>
              </div>
            </div>
          ) : (
            <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
              {filteredFiles.map(file => (
                <div key={file.id} className={`filerow ${selected?.id===file.id ? "sel" : ""}`}
                  onClick={() => setSelected(selected?.id===file.id ? null : file)}>
                  <div className="ftico">
                    {file.thumbnail
                      ? <img src={file.thumbnail} alt=""/>
                      : <span style={{ transform:"scale(0.7)" }}>{getIcon(file.type, current.color, 26)}</span>}
                  </div>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div translate="no" className="fname">{file.name}</div>
                    <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                      <span className="fmeta">{file.count?`${file.count} files`:file.size}</span>
                      {file.sourceSection && <span className="synced">🔗 {file.sourceSection}</span>}
                    </div>
                  </div>
                  <div className="fdate">{file.modified}</div>
                  {file.starred && <Star size={13} fill="#D9A55E" color="#D9A55E"/>}
                  {file.locked && <Lock size={13} color={NEG}/>}
                  <div className="facts">
                    <button onClick={e=>{e.stopPropagation(); (continuationFeePaid || current.id === "taxes") ? void downloadFile(file) : toast.error(`Pay the ${feeText} Legacy Continuation Fee to download files`);}}><Download size={13}/></button>
                    <button onClick={e=>{e.stopPropagation(); void previewFile(file);}}><Eye size={13}/></button>
                    <button className="del" title={`Delete ${file.name}`} onClick={e=>{ e.stopPropagation(); void removeFile(file); }}><Trash2 size={13}/></button>
                  </div>
                </div>
              ))}
              <div
                onDragOver={e=>{e.preventDefault();setDragging(true);}}
                onDragLeave={()=>setDragging(false)}
                onDrop={e=>{e.preventDefault();setDragging(false);doUpload(current.id,e.dataTransfer.files);}}
                onClick={() => fileRef.current?.click()}
                className={`uploadtile ${dragging ? "on" : ""}`} style={{ minHeight:56, flexDirection:"row" }}>
                <Upload size={16}/>
                <span style={{ fontSize:15 }}>Upload or drop files</span>
              </div>
            </div>
          )
        )}
      </div>

      {dialog && <FolderModal dialog={dialog} onClose={() => setDialog(null)} onSave={saveDialog}/>}

      {/* File detail panel */}
      {selected && (
        <div className="card detail">
          <div className="dhead">
            <div translate="no" className="dname">{selected.name}</div>
            <button className="dclose" onClick={() => setSelected(null)}><X size={14}/></button>
          </div>
          {selected.thumbnail && <img src={selected.thumbnail} alt=""/>}
          <div>
            {[
              ["Type", selected.type.toUpperCase()],
              ["Size", selected.size ?? `${selected.count} files`],
              ["Modified", selected.modified ?? "—"],
              ["Encrypted", "AES-256"],
            ].map(([l,v]) => (
              <div key={l as string} className="drow">
                <span className="dk">{l}</span>
                <span className="dv">{v}</span>
              </div>
            ))}
          </div>
          <div className="dbtns">
            <button className="dbtn ghost" onClick={() => (continuationFeePaid || current?.id === "taxes") ? void downloadFile(selected) : toast.error(`Pay the ${feeText} Legacy Continuation Fee to download`)}>
              <Download size={13}/> Download
            </button>
            <button className="dbtn solid" onClick={() => previewFile(selected)}>
              <Eye size={13}/> Preview
            </button>
          </div>
          <div className="dbtns">
            <button className="dbtn ghost neutral" disabled={uploading} onClick={() => askReplace(selected)}
              title="Upload a newer version in its place">
              <RefreshCw size={13}/> Replace
            </button>
            <button className="dbtn ghost danger" onClick={() => void removeFile(selected)}>
              <Trash2 size={13}/> Delete
            </button>
          </div>
        </div>
      )}
      {/* Replace picks one file; it takes the old file's folder and set. */}
      <input ref={replaceRef} type="file" className="hidden" accept={current?.acceptedTypes}
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; void doReplace(f); }}/>
      {previewing?.filePath && (
        <FilePreviewModal file={{ name: previewing.name, filePath: previewing.filePath, type: previewing.type }}
          onClose={() => setPreviewing(null)}
          onDownload={() => (continuationFeePaid || current?.id === "taxes") ? void downloadFile(previewing) : toast.error(`Pay the ${feeText} Legacy Continuation Fee to download`)}/>
      )}
      {secretOpen && <SecretVaultPanel onClose={() => setSecretOpen(false)}/>}
    </div>
  );
}
