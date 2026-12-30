/**
 * MessagesToLovedOnes — personal messages held in escrow and released later.
 *
 * Distinct from Digital Diary (a private journal for yourself) and from
 * Memories (shared media). A message here is addressed to one named person and
 * has a delivery trigger: on your passing, on a fixed date, or on a recurring
 * birthday/anniversary. Nothing is sent until its trigger fires.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Heart, Plus, X, Mic, Video, FileText, Play, Pause, Square, Trash2,
  Clock, CalendarDays, Send, Lock, CheckCircle2, Pencil, Search,
  ChevronDown, ChevronUp,
} from "lucide-react";
import { toast } from "sonner";
import { tables } from "../services/supabase";
import { persistMediaValue, useStoredFileUrl } from "../services/storedFiles";
import { useAuth } from "../context/AuthContext";
import { useDemo } from "../context/DemoContext";
import heroMessagesPhoto from "../../imports/messages_hero_photo.webp";
import { useSingleFlight } from "../hooks/useSingleFlight";

/* ── Royal Vault Blue palette (matched to the redesigned dashboard, calendar, AI assistant, file cabinet, legacy vault, folders & final wishes) ── */
const TEXT    = "#EFF2F9";
const SOFT    = "#BCC5DA";
const MUTED   = "#A3ADC9";
const FAINT   = "#929CBC";
const ACCENT  = "#5B6EE1";
const ACCENT2 = "#5BA7D6";
const POS     = "#5FBE91";
const WARN    = "#D9A55E";
const NEG     = "#D06B6B";

type Medium = "letter" | "voice" | "video";
type Trigger = "on_passing" | "on_date" | "birthday" | "anniversary";
type Status = "draft" | "sealed" | "delivered";

interface Message {
  id: string;
  title: string;
  recipient: string;
  /** Where the message is emailed when it is due (migration 050). */
  recipientEmail?: string;
  /** Last delivery, and the last delivery error, if any. */
  deliveredAt?: string;
  deliveryError?: string;
  relationship: string;
  medium: Medium;
  trigger: Trigger;
  triggerDate?: string;
  status: Status;
  body: string;
  duration?: string;
  /** Object URL for a locally recorded voice/video blob (demo-only, not persisted). */
  mediaUrl?: string;
  created: string;
  /** Sealed messages are read-only until unsealed — mirrors the real escrow rule. */
  sealedOn?: string;
}

const MEDIUM_META: Record<Medium, { label: string; icon: React.ReactNode; color: string }> = {
  letter: { label: "Letter", icon: <FileText size={14} />, color: "#6E90C9" },
  voice:  { label: "Voice",  icon: <Mic size={14} />,      color: "#D99A6B" },
  video:  { label: "Video",  icon: <Video size={14} />,    color: "#FC8181" },
};

const TRIGGER_META: Record<Trigger, { label: string; short: string; color: string }> = {
  on_passing:  { label: "Delivered after my passing",     short: "On passing",   color: "#6FAE8B" },
  on_date:     { label: "Delivered on a specific date",   short: "On date",      color: "#F6AD55" },
  birthday:    { label: "Delivered each birthday",        short: "Birthday",     color: "#FC8181" },
  anniversary: { label: "Delivered each anniversary",     short: "Anniversary",  color: "#ED8936" },
};

const STATUS_META: Record<Status, { label: string; color: string }> = {
  draft:     { label: "Draft",     color: "#8A9AB8" },
  sealed:    { label: "Sealed",    color: "#D99A6B" },
  delivered: { label: "Delivered", color: "#6E90C9" },
};

/** Trigger dates are stored as ISO (what <input type="date"> gives us) but
 *  must never be shown raw — "2028-07-24" reads as a database field, not a date. */
const fmtTriggerDate = (isoStr?: string) => {
  if (!isoStr) return "";
  const [y, m, d] = isoStr.split("-").map(Number);
  if (!y || !m || !d) return isoStr;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

/* Recipients are the account's own contacts. This list used to be a fixed
   family (Sarah Johnson, Michael/Emily/Tyler/Lily/Robert Doe) offered to
   every user regardless of who they had actually added. */
interface Recipient { name: string; relationship: string; email?: string }

/* Rows come from the `messages_to_loved_ones` table — the screen used to open
   on sample letters identical for every account and lost on refresh. */

// duration_s is INTEGER in the table; the UI shows "6:38".
const toDuration = (secs: number | null | undefined) => {
  if (secs === null || secs === undefined) return undefined;
  const m = Math.floor(Number(secs) / 60), ss = Math.floor(Number(secs) % 60);
  return `${m}:${String(ss).padStart(2, "0")}`;
};
const fromDuration = (v: string | undefined) => {
  if (!v) return null;
  const [m, ss] = v.split(":").map(Number);
  return Number.isFinite(m) && Number.isFinite(ss) ? m * 60 + ss : null;
};

/* Whisper-fine matte grain (data-URI so nothing loads over the network). */
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

/* All styling scoped under .fpd-msg so nothing else in the app is affected. */
const MSG_CSS = `
.fpd-msg{position:relative;min-height:100%;background:radial-gradient(1200px 460px at 60% -140px,rgba(91,110,225,0.10),transparent 70%);}
.fpd-msg *{box-sizing:border-box;}
.fpd-msg-grain{position:absolute;inset:0;z-index:0;pointer-events:none;opacity:.03;mix-blend-mode:overlay;background-image:${GRAIN};}
.fpd-msg .wrap{max-width:1240px;margin:0 auto;padding:24px 30px 42px;display:flex;flex-direction:column;gap:18px;position:relative;z-index:1;}

/* photo hero banner — same full-bleed treatment as the Dashboard's hero,
   tinted toward the brand palette via background-blend-mode so it reads as
   one system rather than a flat stock photo. Hover zooms the art only. */
.fpd-msg .hbanner{position:relative;overflow:hidden;border-radius:22px;min-height:220px;display:flex;align-items:stretch;background:#0A0F1A;border:1px solid rgba(255,255,255,0.06);isolation:isolate;flex-shrink:0;}
.fpd-msg .hbanner .art{position:absolute;inset:-6%;z-index:0;transition:transform .7s cubic-bezier(.16,1,.3,1);transform:scale(1);pointer-events:none;background-size:cover;background-position:center;background-blend-mode:color;}
.fpd-msg .hbanner:hover .art{transform:scale(1.08);}
.fpd-msg .hbanner .scrim{position:absolute;inset:0;z-index:1;background:linear-gradient(100deg,#070A12 0%,rgba(7,10,18,0.94) 32%,rgba(7,10,18,0.58) 60%,rgba(7,10,18,0.18) 100%);pointer-events:none;}
.fpd-msg .hbanner .hcontent{position:relative;z-index:2;padding:30px 34px;display:flex;flex-direction:column;justify-content:center;max-width:480px;}
.fpd-msg .hbanner .heyebrow{display:inline-flex;align-items:center;gap:8px;align-self:flex-start;padding:6px 13px;border-radius:99px;background:rgba(91,110,225,0.14);border:1px solid rgba(91,110,225,0.36);color:#AEB9F5;font-size:12.5px;font-weight:700;letter-spacing:0.13em;text-transform:uppercase;margin-bottom:14px;font-family:var(--font-mono);}
.fpd-msg .hbanner h1{font-family:var(--font-display);font-size:36.5px;font-weight:700;line-height:1.14;letter-spacing:-0.02em;margin:0 0 10px;color:${TEXT};}
.fpd-msg .hbanner h1 .accent{background:linear-gradient(90deg,${ACCENT2},${ACCENT});-webkit-background-clip:text;background-clip:text;color:transparent;}
.fpd-msg .hbanner p{color:${SOFT};font-size:17px;line-height:1.6;max-width:400px;margin:0 0 20px;}
.fpd-msg .hbanner .hactions{display:flex;gap:10px;flex-wrap:wrap;}
.fpd-msg .hbanner .hbtn{display:inline-flex;align-items:center;gap:8px;padding:11px 18px;border-radius:99px;font-size:15.5px;font-weight:700;cursor:pointer;font-family:var(--font-body);border:none;transition:transform .18s,filter .18s;}
.fpd-msg .hbanner .hbtn:hover{transform:translateY(-1px);}
.fpd-msg .hbanner .hbtn.primary{background:linear-gradient(180deg,#7E6BD8,${ACCENT});color:#fff;box-shadow:0 14px 30px -12px rgba(91,110,225,0.75),inset 0 1px 0 rgba(255,255,255,0.18);}
.fpd-msg .hbanner .hbtn.ghost{background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.16);color:#fff;}
.fpd-msg .hbanner .hbtn.ghost:hover{background:rgba(255,255,255,0.1);}
@media (max-width:640px){.fpd-msg .hbanner{min-height:auto;} .fpd-msg .hbanner .hcontent{padding:24px 22px;max-width:none;} .fpd-msg .hbanner h1{font-size:29px;}}

.fpd-msg .card{background:#101728;border:1px solid rgba(255,255,255,0.06);border-radius:22px;}
.fpd-msg .card.pad{padding:28px;}
.fpd-msg .eyebrow{font-size:12.5px;font-weight:600;color:${MUTED};display:flex;align-items:center;gap:7px;}
.fpd-msg .sec-title{display:flex;align-items:center;gap:9px;font-family:var(--font-display);font-size:17.5px;font-weight:600;color:${TEXT};margin-bottom:16px;}
.fpd-msg .sec-title .tick{width:3px;height:13px;border-radius:2px;background:linear-gradient(180deg,${ACCENT2},${ACCENT});}

/* header */
.fpd-msg .pg-head{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap;}
.fpd-msg .pg-h1{font-size:30px;color:${TEXT};font-weight:600;margin:9px 0 5px;letter-spacing:-0.02em;font-family:var(--font-display);}
.fpd-msg .pg-sub{color:${MUTED};font-size:16px;max-width:640px;line-height:1.6;}
.fpd-msg .btn-primary{display:inline-flex;align-items:center;gap:8px;padding:10px 17px;border-radius:99px;background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;font-size:15.5px;font-weight:600;box-shadow:0 8px 20px -8px rgba(91,110,225,0.7),inset 0 1px 0 rgba(255,255,255,0.035);transition:filter .18s,transform .18s;border:none;cursor:pointer;font-family:var(--font-body);flex-shrink:0;}
.fpd-msg .btn-primary:hover{filter:brightness(1.08);transform:translateY(-1px);}
.fpd-msg .btn-sec{display:inline-flex;align-items:center;gap:7px;padding:9px 15px;border-radius:99px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);color:${MUTED};font-size:15.5px;font-weight:600;cursor:pointer;font-family:var(--font-body);}

/* KPI ledger */
.fpd-msg .kpi-stack{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;}
.fpd-msg .kpi-mini{display:flex;align-items:flex-start;gap:14px;padding:20px 18px;border-radius:18px;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.06);transition:background .15s,border-color .15s,transform .15s;}
.fpd-msg .kpi-mini:hover{background:#101728;border-color:rgba(255,255,255,0.13);transform:translateY(-1px);}
.fpd-msg .kpi-mini-ico{width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;flex-shrink:0;box-shadow:inset 0 1px 0 rgba(255,255,255,0.08);}
.fpd-msg .kpi-mini-txt{flex:1;min-width:0;}
.fpd-msg .kpi-mini-val{font-family:var(--font-display);font-size:27.5px;font-weight:700;color:${TEXT};line-height:1.15;letter-spacing:-0.01em;font-variant-numeric:tabular-nums;}
.fpd-msg .kpi-mini-lbl{font-size:14.5px;color:${MUTED};margin-top:4px;}
.fpd-msg .kpi-mini-sub{font-size:14px;color:${MUTED};margin-top:5px;display:flex;align-items:center;gap:6px;}
.fpd-msg .kpi-mini-sub .dt{width:5px;height:5px;border-radius:50%;flex-shrink:0;}
@media (max-width:640px){.fpd-msg .kpi-stack{grid-template-columns:1fr 1fr;}}
@media (max-width:430px){.fpd-msg .kpi-stack{grid-template-columns:1fr;}}

/* segmented tabs + search */
.fpd-msg .seg{display:flex;gap:3px;padding:3px;border-radius:16px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);width:fit-content;}
.fpd-msg .seg button{display:inline-flex;align-items:center;gap:7px;padding:9px 14px;border-radius:99px;font-size:15.5px;font-weight:600;color:${MUTED};background:none;border:none;cursor:pointer;font-family:var(--font-body);transition:color .18s,background .18s;}
.fpd-msg .seg button.on{background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;box-shadow:0 6px 16px -8px rgba(91,110,225,0.8);}
.fpd-msg .seg .segcount{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:99px;background:rgba(255,255,255,0.1);font-family:var(--font-mono);font-size:12.5px;}
.fpd-msg .seg button.on .segcount{background:rgba(255,255,255,0.25);}
.fpd-msg .searchbar{display:flex;align-items:center;gap:9px;padding:0 13px;height:40px;min-width:240px;border-radius:99px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);color:${FAINT};transition:border-color .18s,box-shadow .18s;}
.fpd-msg .searchbar:focus-within{border-color:rgba(91,110,225,0.5);box-shadow:0 0 0 3px rgba(91,110,225,0.12);}
.fpd-msg .searchbar input{flex:1;background:transparent;border:none;outline:none;color:${TEXT};font-size:15.5px;font-family:var(--font-body);}
.fpd-msg .searchbar input::placeholder{color:${FAINT};}
.fpd-msg .searchbar button{background:none;border:none;color:${MUTED};display:flex;cursor:pointer;}

/* recipient groups + tags */
.fpd-msg .rgroup-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px;}
.fpd-msg .ravatar{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,${ACCENT},${ACCENT2});color:#fff;font-size:14px;font-weight:700;flex-shrink:0;}
.fpd-msg .rname{font-family:var(--font-display);font-size:19px;font-weight:600;color:${TEXT};}
.fpd-msg .rrel{color:${MUTED};font-size:15px;}
.fpd-msg .tag{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:99px;font-family:var(--font-mono);font-size:12.5px;font-weight:700;letter-spacing:0.04em;flex-shrink:0;}

/* message rows */
.fpd-msg .mrows{display:flex;flex-direction:column;gap:10px;}
.fpd-msg .mrow{border-radius:16px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);transition:border-color .18s;}
.fpd-msg .mrow-head{width:100%;display:flex;align-items:flex-start;gap:12px;padding:16px;background:none;border:none;cursor:pointer;text-align:left;font-family:var(--font-body);}
.fpd-msg .mrow-ico{width:36px;height:36px;border-radius:18px;flex-shrink:0;display:flex;align-items:center;justify-content:center;}
.fpd-msg .mrow-title{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:6px;}
.fpd-msg .mrow-title span.t{color:${TEXT};font-size:17.5px;font-weight:600;}
.fpd-msg .mrow-tags{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}
.fpd-msg .mrow-preview{color:${MUTED};font-size:15px;margin-top:8px;line-height:1.6;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;}
.fpd-msg .mrow-date{color:${FAINT};font-family:var(--font-mono);font-size:13.5px;flex-shrink:0;white-space:nowrap;}
.fpd-msg .mrow-body{padding:0 16px 16px;border-top:1px solid rgba(255,255,255,0.08);margin-top:2px;padding-top:14px;}
.fpd-msg .mrow-media{padding:12px 14px;border-radius:18px;background:#0B111D;border:1px solid rgba(255,255,255,0.08);margin-bottom:12px;}
.fpd-msg .mrow-text{padding:12px 14px;border-radius:18px;background:#0B111D;border:1px solid rgba(255,255,255,0.08);color:${SOFT};font-size:16px;line-height:1.85;white-space:pre-wrap;}
.fpd-msg .mrow-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:12px;}
.fpd-msg .mrow-when{display:flex;align-items:center;gap:6px;color:${MUTED};font-size:14.5px;}
.fpd-msg .mrow-actions{display:flex;align-items:center;gap:8px;}
.fpd-msg .btn-ghost-sm{display:inline-flex;align-items:center;gap:6px;padding:8px 13px;border-radius:99px;font-size:15px;font-weight:600;cursor:pointer;font-family:var(--font-body);background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);}
.fpd-msg .btn-del{width:36px;height:36px;border-radius:18px;background:rgba(208,107,107,0.1);color:${NEG};border:1px solid rgba(208,107,107,0.2);display:flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;}
.fpd-msg .sample-tag{font-family:var(--font-mono);font-size:12.5px;color:${MUTED};margin-top:3px;letter-spacing:0.04em;}

/* empty state */
.fpd-msg .empty{display:flex;flex-direction:column;align-items:center;text-align:center;padding:54px 24px;gap:8px;}
.fpd-msg .empty-ico{width:52px;height:52px;border-radius:18px;background:rgba(91,110,225,0.10);border:1px solid rgba(91,110,225,0.24);color:#FFFFFF;display:flex;align-items:center;justify-content:center;margin-bottom:8px;}
.fpd-msg .empty-title{color:${TEXT};font-size:19px;font-weight:600;}
.fpd-msg .empty-desc{color:${MUTED};font-size:15.5px;max-width:360px;line-height:1.6;margin-bottom:6px;}

/* delivery-works notes */
.fpd-msg .dgrid2{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
@media (max-width:900px){.fpd-msg .dgrid2{grid-template-columns:1fr;}}
.fpd-msg .note{display:flex;align-items:flex-start;gap:12px;padding:14px 16px;border-radius:16px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);}
.fpd-msg .note .nt-title{color:${TEXT};font-size:16px;font-weight:600;margin-bottom:3px;}
.fpd-msg .note .nt-desc{color:${MUTED};font-size:14.5px;line-height:1.6;}

/* recorder panel */
.fpd-msg .rec-panel{border-radius:18px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);padding:20px;text-align:center;}
.fpd-msg .rec-video{width:100%;max-height:200px;border-radius:16px;background:#0B111D;margin-bottom:12px;object-fit:cover;}
.fpd-msg .rec-dot{width:64px;height:64px;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 12px;transition:box-shadow .3s;}
.fpd-msg .rec-time{font-family:var(--font-mono);font-size:30px;font-weight:700;margin-bottom:4px;}
.fpd-msg .rec-status{color:${MUTED};font-size:14.5px;margin-bottom:14px;}
.fpd-msg .rec-btn{display:inline-flex;align-items:center;gap:8px;padding:10px 20px;border-radius:16px;font-size:16px;font-weight:600;border:none;cursor:pointer;font-family:var(--font-body);}
.fpd-msg .rec-hint{font-family:var(--font-mono);font-size:13.5px;margin-top:12px;}
.fpd-msg .rec-saved{display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-radius:16px;background:#0F1624;border:1px solid rgba(95,190,145,0.3);}
.fpd-msg .rerecord{color:${NEG};font-size:15px;font-weight:600;background:none;border:none;cursor:pointer;font-family:var(--font-body);}

/* medium picker in compose modal */
.fpd-msg .medium-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;}
.fpd-msg .medium-btn{display:flex;flex-direction:column;align-items:center;gap:6px;padding:13px 8px;border-radius:16px;font-size:15.5px;font-weight:600;cursor:pointer;font-family:var(--font-body);background:#0F1624;border:1px solid rgba(255,255,255,0.08);color:${MUTED};transition:all .16s;}
.fpd-msg .word-count{font-family:var(--font-mono);font-size:13.5px;color:${FAINT};margin-top:5px;}

/* modal */
.fpd-msg .backdrop{position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(5,8,14,0.75);backdrop-filter:blur(8px);}
.fpd-msg .modal{width:100%;max-width:620px;max-height:90vh;overflow-y:auto;}
.fpd-msg .modal-head{display:flex;align-items:center;justify-content:space-between;padding:18px 22px;border-bottom:1px solid rgba(255,255,255,0.08);}
.fpd-msg .modal-head h3{font-family:var(--font-display);font-size:20px;color:${TEXT};font-weight:600;}
.fpd-msg .modal-head button{background:none;border:none;color:${MUTED};cursor:pointer;display:flex;}
.fpd-msg .modal-body{padding:22px;display:flex;flex-direction:column;gap:14px;}
.fpd-msg .field label{display:block;margin-bottom:6px;font-size:12px;font-weight:600;color:${MUTED};}
.fpd-msg .field-hint{display:block;margin-top:6px;font-size:12.5px;color:${MUTED};line-height:1.5;}
.fpd-msg .field input,.fpd-msg .field select,.fpd-msg .field textarea{width:100%;padding:11px 13px;border-radius:18px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);color:${TEXT};font-size:16px;outline:none;font-family:var(--font-body);transition:border-color .18s,box-shadow .18s;}
.fpd-msg .field input::placeholder,.fpd-msg .field textarea::placeholder{color:${FAINT};}
.fpd-msg .field input:focus,.fpd-msg .field select:focus,.fpd-msg .field textarea:focus{border-color:rgba(91,110,225,0.5);box-shadow:0 0 0 3px rgba(91,110,225,0.12);}
.fpd-msg .field-row{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
@media (max-width:640px){.fpd-msg .field-row{grid-template-columns:1fr;}}
.fpd-msg .modal-foot{display:flex;align-items:center;justify-content:flex-end;gap:10px;padding:16px 22px;border-top:1px solid rgba(255,255,255,0.08);}
.fpd-msg .save{display:inline-flex;align-items:center;gap:8px;padding:10px 18px;border-radius:18px;font-size:16px;font-weight:700;border:none;cursor:pointer;background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;font-family:var(--font-body);transition:filter .18s;}
.fpd-msg .save:hover{filter:brightness(1.08);}
`;

/* Plays a saved recording through a short-lived signed link. */
function StoredMedia({ value, video }: { value: string; video: boolean }) {
  const url = useStoredFileUrl(value);
  if (!url) return <div style={{ color: "var(--muted-foreground)", fontSize: 14 }}>Loading recording…</div>;
  return video
    ? <video src={url} controls playsInline style={{ width: "100%", maxHeight: 300, borderRadius: 10, background: "#0B1120" }} />
    : <audio src={url} controls style={{ width: "100%" }} />;
}

/* ── Recorder — real capture via getUserMedia + MediaRecorder.
   This must genuinely record: a user leaving a goodbye video has no way to
   discover a simulated capture failed, and by the time anyone checks they are
   not around to re-record it. Matches the pattern already used in
   DigitalDiary.tsx and FamilyMemories.tsx. ── */
function RecorderPanel({ medium, onCapture }: { medium: Medium; onCapture: (dur: string, blob: Blob, url: string) => void }) {
  const [state, setState] = useState<"idle" | "recording" | "paused">("idle");
  const [secs, setSecs] = useState(0);
  const [denied, setDenied] = useState(false);
  const timer = useRef<number | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const preview = useRef<HTMLVideoElement | null>(null);
  const secsRef = useRef(0);

  /* Keep a ref alongside state — MediaRecorder.onstop closes over stale state. */
  const tick = () => setSecs(s => { secsRef.current = s + 1; return s + 1; });

  /* Release camera/mic if the modal closes mid-recording. */
  useEffect(() => () => {
    if (timer.current) window.clearInterval(timer.current);
    stream.current?.getTracks().forEach(t => t.stop());
  }, []);

  const start = async () => {
    try {
      const constraints = medium === "voice" ? { audio: true } : { audio: true, video: true };
      const s = await navigator.mediaDevices.getUserMedia(constraints);
      stream.current = s;
      if (medium === "video" && preview.current) {
        preview.current.srcObject = s;
        await preview.current.play().catch(() => {});
      }
      chunks.current = [];
      const mr = new MediaRecorder(s);
      mr.ondataavailable = e => { if (e.data.size > 0) chunks.current.push(e.data); };
      mr.onstop = () => {
        const type = medium === "voice" ? "audio/webm" : "video/webm";
        const blob = new Blob(chunks.current, { type });
        const d = secsRef.current;
        const dur = `${Math.floor(d / 60)}:${String(d % 60).padStart(2, "0")}`;
        s.getTracks().forEach(t => t.stop());
        stream.current = null;
        if (blob.size === 0) {
          toast.error("Nothing was captured — please try again.");
          return;
        }
        onCapture(dur, blob, URL.createObjectURL(blob));
        toast.success(`${MEDIUM_META[medium].label} recorded — ${dur}`);
      };
      mr.start();
      recorder.current = mr;
      setDenied(false);
      setState("recording");
      secsRef.current = 0;
      setSecs(0);
      timer.current = window.setInterval(tick, 1000);
    } catch {
      setDenied(true);
      toast.error(medium === "voice"
        ? "Microphone access denied. Allow microphone access to record."
        : "Camera access denied. Allow camera and microphone access to record.");
    }
  };

  const pause = () => {
    recorder.current?.pause();
    setState("paused");
    if (timer.current) window.clearInterval(timer.current);
  };
  const resume = () => {
    recorder.current?.resume();
    setState("recording");
    timer.current = window.setInterval(tick, 1000);
  };
  const stop = () => {
    if (timer.current) window.clearInterval(timer.current);
    recorder.current?.stop();
    recorder.current = null;
    setState("idle");
    setSecs(0);
  };

  const mm = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const color = MEDIUM_META[medium].color;

  return (
    <div className="rec-panel" style={{ borderColor: `${color}33` }}>
      {/* Live camera preview — so the user can see they are actually on camera */}
      {medium === "video" && (
        <video
          ref={preview}
          muted
          playsInline
          className="rec-video"
          style={{ display: state === "idle" ? "none" : "block", transform: "scaleX(-1)" }}
        />
      )}
      <div className="rec-dot" style={{
        background: `${color}1A`, color,
        boxShadow: state === "recording" ? `0 0 0 6px ${color}18` : "none",
        display: medium === "video" && state !== "idle" ? "none" : "flex",
      }}>
        {medium === "voice" ? <Mic size={26} /> : <Video size={26} />}
      </div>

      <div className="rec-time" style={{ color: state === "recording" ? color : TEXT }}>
        {mm}
      </div>
      <div className="rec-status">
        {state === "idle" ? `Ready to record your ${MEDIUM_META[medium].label.toLowerCase()} message`
          : state === "recording" ? "Recording…" : "Paused"}
      </div>

      <div className="flex items-center justify-center gap-2">
        {state === "idle" && (
          <button onClick={start} className="rec-btn" style={{ background: color, color: "#fff" }}>
            <Play size={14} /> Start Recording
          </button>
        )}
        {state === "recording" && (
          <>
            <button onClick={pause} className="rec-btn" style={{ background: `${WARN}26`, color: WARN }}>
              <Pause size={14} /> Pause
            </button>
            <button onClick={stop} className="rec-btn" style={{ background: `${NEG}26`, color: NEG }}>
              <Square size={13} /> Stop &amp; Save
            </button>
          </>
        )}
        {state === "paused" && (
          <>
            <button onClick={resume} className="rec-btn" style={{ background: `${color}26`, color }}>
              <Play size={14} /> Resume
            </button>
            <button onClick={stop} className="rec-btn" style={{ background: `${NEG}26`, color: NEG }}>
              <Square size={13} /> Stop &amp; Save
            </button>
          </>
        )}
      </div>
      <div className="rec-hint" style={{ color: denied ? NEG : FAINT }}>
        {denied
          ? `${medium === "voice" ? "MICROPHONE" : "CAMERA"} BLOCKED — ENABLE IT IN YOUR BROWSER AND RETRY`
          : "SAVED TO YOUR VAULT WHEN YOU SAVE THE MESSAGE"}
      </div>
    </div>
  );
}

/* ── Compose / edit modal ── */
function ComposeModal({
  editing, onClose, onSave,
}: { editing: Message | null; onClose: () => void; onSave: (m: Message) => void }) {
  const { busy: saving, guard } = useSingleFlight();
  const { contacts } = useDemo();
  /* Contacts can repeat across types (a guardian who is also a legacy
     contact), so collapse by name for the picker. */
  const recipients: Recipient[] = useMemo(() => {
    const byName = new Map<string, Recipient>();
    for (const c of contacts) {
      if (!c.name?.trim()) continue;
      if (!byName.has(c.name)) byName.set(c.name, { name: c.name, relationship: c.relationship ?? "", email: c.email ?? "" });
    }
    return [...byName.values()].sort((x, y) => x.name.localeCompare(y.name));
  }, [contacts]);

  const [form, setForm] = useState<Partial<Message>>(
    editing ?? { medium: "letter", trigger: "on_passing", status: "draft", body: "", title: "" }
  );

  const setF = <K extends keyof Message>(k: K, v: Message[K]) => setForm(p => ({ ...p, [k]: v }));

  /* Not everyone a letter is for is a saved contact (a grandchild not yet
     old enough to be one), so the picker also takes a typed name. An
     existing message whose recipient isn't in the list opens typed. */
  const [customRecipient, setCustomRecipient] = useState(
    () => !!editing?.recipient && !contacts.some(c => c.name === editing.recipient)
  );

  /* Escape closes the dialog — expected of any modal, and without it the
     overlay traps clicks for anyone who opens it by accident. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = () => {
    if (!form.title?.trim()) return toast.error("Give the message a title.");
    if (!form.recipient?.trim()) return toast.error(customRecipient ? "Type the recipient's name." : "Choose who this message is for.");
    if (form.medium === "letter" && !form.body?.trim()) return toast.error("Write something before saving.");
    if (form.medium !== "letter" && !form.duration && !editing) return toast.error("Record the message before saving.");
    if ((form.trigger === "on_date" || form.trigger === "birthday" || form.trigger === "anniversary") && !form.triggerDate) {
      return toast.error("Pick the delivery date.");
    }

    if (form.recipientEmail?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.recipientEmail.trim())) {
      toast.error("Check the recipient's email address"); return;
    }
    const rec = customRecipient ? undefined : recipients.find(r => r.name === form.recipient);
    onSave({
      id: editing?.id ?? `m${Date.now()}`,
      title: form.title!.trim(),
      recipient: form.recipient!.trim(),
      recipientEmail: (form.recipientEmail ?? "").trim() || undefined,
      relationship: customRecipient ? (form.relationship ?? "").trim() : rec?.relationship ?? "",
      medium: form.medium as Medium,
      trigger: form.trigger as Trigger,
      triggerDate: form.triggerDate,
      status: (form.status as Status) ?? "draft",
      body: form.body ?? "",
      duration: form.duration,
      mediaUrl: form.mediaUrl,
      created: editing?.created ?? new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      sealedOn: editing?.sealedOn,
    });
  };

  return (
    <div className="backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="card modal">
        <div className="modal-head">
          <h3>{editing ? "Edit Message" : "New Message"}</h3>
          <button onClick={onClose}><X size={18} /></button>
        </div>

        <div className="modal-body">
          {/* Medium picker */}
          <div className="field">
            <label>Format</label>
            <div className="medium-grid">
              {(Object.keys(MEDIUM_META) as Medium[]).map(m => {
                const meta = MEDIUM_META[m];
                const on = form.medium === m;
                return (
                  <button key={m} onClick={() => setF("medium", m)} className="medium-btn"
                    style={{
                      background: on ? `${meta.color}1F` : "#0F1624",
                      borderColor: on ? meta.color : "rgba(255,255,255,0.09)",
                      color: on ? meta.color : MUTED,
                    }}>
                    {meta.icon} {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field">
            <label>Title *</label>
            <input value={form.title ?? ""} spellCheck
              onChange={e => setF("title", e.target.value)}
              placeholder="e.g. To my daughter on her wedding day" />
          </div>

          <div className="field-row">
            <div className="field">
              <label>Recipient *</label>
              <select value={customRecipient ? "__other__" : form.recipient ?? ""}
                onChange={e => {
                  if (e.target.value === "__other__") {
                    setCustomRecipient(true);
                    setF("recipient", "");
                    setF("relationship", "");
                  } else {
                    setCustomRecipient(false);
                    setF("recipient", e.target.value);
                    const known = recipients.find(r => r.name === e.target.value);
                    if (known?.email && !form.recipientEmail) setF("recipientEmail", known.email);
                  }
                }}>
                <option value="">{recipients.length ? "Select a person…" : "No contacts yet"}</option>
                {recipients.map(r => (
                  <option key={r.name} value={r.name}>
                    {r.relationship ? `${r.name} — ${r.relationship}` : r.name}
                  </option>
                ))}
                <option value="__other__">Someone else — type a name</option>
              </select>
              {customRecipient ? (
                <>
                  <input style={{ marginTop: 8 }} value={form.recipient ?? ""} autoFocus
                    onChange={e => setF("recipient", e.target.value)}
                    placeholder="Recipient's name" />
                  <input style={{ marginTop: 8 }} value={form.relationship ?? ""}
                    onChange={e => setF("relationship", e.target.value)}
                    placeholder="Relationship (optional), e.g. Granddaughter" />
                </>
              ) : recipients.length === 0 && (
                <span className="field-hint">
                  Pick "Someone else" to type a name, or add them under Legacy or Guardian Contacts.
                </span>
              )}
            </div>
            <div className="field">
              <label>Delivery Trigger</label>
              <select value={form.trigger ?? "on_passing"} onChange={e => setF("trigger", e.target.value as Trigger)}>
                {(Object.keys(TRIGGER_META) as Trigger[]).map(t => (
                  <option key={t} value={t}>{TRIGGER_META[t].label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label>Recipient's Email (for delivery)</label>
            <input type="email" value={form.recipientEmail ?? ""} onChange={e => setF("recipientEmail", e.target.value)}
              placeholder="name@example.com" autoComplete="off" />
            <span className="field-hint">
              When the message is due we email them a private link to it. Without an address it can't be delivered.
            </span>
          </div>

          {form.trigger !== "on_passing" && (
            <div className="field">
              <label>Delivery Date *</label>
              <input type="date" value={form.triggerDate ?? ""} onChange={e => setF("triggerDate", e.target.value)} />
            </div>
          )}

          {/* Body or recorder */}
          {form.medium === "letter" ? (
            <div className="field">
              <label>Message *</label>
              <textarea style={{ minHeight: 160 }} value={form.body ?? ""} spellCheck
                onChange={e => setF("body", e.target.value)}
                placeholder="Write what you'd want them to read…" />
              <div className="word-count">{(form.body ?? "").trim().split(/\s+/).filter(Boolean).length} words</div>
            </div>
          ) : (
            <div className="field">
              <label>Recording *</label>
              {form.duration ? (
                <div className="rec-saved">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={15} color="#FFFFFF" />
                    <span style={{ color: TEXT, fontSize: 16 }}>Recording captured — {form.duration}</span>
                  </div>
                  <button className="rerecord" onClick={() => setF("duration", undefined as never)}>Re-record</button>
                </div>
              ) : (
                <RecorderPanel
                  medium={form.medium as Medium}
                  onCapture={(d, _blob, url) => { setF("duration", d); setF("mediaUrl", url); }}
                />
              )}
              <textarea style={{ marginTop: 10, minHeight: 70 }} value={form.body ?? ""} spellCheck
                onChange={e => setF("body", e.target.value)}
                placeholder="Optional description — what this recording covers" />
            </div>
          )}
        </div>

        <div className="modal-foot">
          <button className="btn-sec" onClick={onClose}>Cancel</button>
          <button className="save" onClick={guard(submit)} disabled={saving}>
            <Send size={14} /> {editing ? "Save Changes" : "Save Message"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function MessagesToLovedOnes() {
  const { authUser } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);

  const reload = useCallback(async () => {
    if (!authUser) { setMessages([]); return; }
    const { data, error } = await tables.messagesToLovedOnes.list(authUser.id);
    if (error) { toast.error(`Could not load messages: ${error.message}`); return; }
    setMessages((data ?? []).map(r => ({
      id: String(r.id),
      title: String(r.title ?? ""),
      recipient: String(r.recipient_name ?? ""),
      recipientEmail: (r.recipient_email as string | null) ?? undefined,
      deliveredAt: (r.delivered_at as string | null) ?? undefined,
      deliveryError: (r.delivery_error as string | null) ?? undefined,
      relationship: String(r.relationship ?? ""),
      medium: (r.medium as Medium) ?? "letter",
      trigger: (r.trigger_type as Trigger) ?? "on_passing",
      triggerDate: (r.trigger_date as string | null) ?? undefined,
      status: (r.status as Status) ?? "draft",
      body: String(r.body ?? ""),
      duration: toDuration(r.duration_s as number | null),
      mediaUrl: (r.media_url as string | null) ?? undefined,
      created: r.created_at ? new Date(String(r.created_at)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "",
      sealedOn: r.sealed_at ? new Date(String(r.sealed_at)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : undefined,
    })));
  }, [authUser]);

  useEffect(() => { void reload(); }, [reload]);
  const [tab, setTab] = useState<"all" | Medium>("all");
  const [query, setQuery] = useState("");
  const [composing, setComposing] = useState(false);
  const [editing, setEditing] = useState<Message | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const messagesRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return messages.filter(m => {
      if (tab !== "all" && m.medium !== tab) return false;
      if (!q) return true;
      return m.title.toLowerCase().includes(q) || m.recipient.toLowerCase().includes(q) || m.body.toLowerCase().includes(q);
    });
  }, [messages, tab, query]);

  /* Group by recipient so the page reads as "who am I leaving things for" */
  const byRecipient = useMemo(() => {
    const map = new Map<string, Message[]>();
    filtered.forEach(m => {
      const list = map.get(m.recipient) ?? [];
      list.push(m);
      map.set(m.recipient, list);
    });
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [filtered]);

  const save = async (m: Message) => {
    if (!authUser) { toast.error("Sign in to save messages."); return; }

    // A just-recorded take is a blob: URL in browser memory; upload it so
    // the message keeps its recording (it used to be dropped on save).
    let mediaPath: string | null = null;
    if (m.medium !== "letter" && m.mediaUrl) {
      try {
        mediaPath = await persistMediaValue(authUser.id, m.mediaUrl, m.title || "message");
      } catch (err) {
        toast.error(`The recording couldn't be saved: ${(err as Error).message}`);
        return;
      }
    }
    const row = {
      title: m.title, recipient_name: m.recipient, recipient_email: m.recipientEmail ?? null, relationship: m.relationship,
      medium: m.medium, trigger_type: m.trigger,
      trigger_date: m.triggerDate ?? null, status: m.status,
      body: m.body, duration_s: fromDuration(m.duration),
      media_url: mediaPath,
    };

    const { error } = editing
      ? await tables.messagesToLovedOnes.update(m.id, row)
      : await tables.messagesToLovedOnes.add(authUser.id, row);

    if (error) { toast.error(`Could not save: ${error.message}`); return; }

    await reload();
    setComposing(false);
    setEditing(null);
    toast.success(editing ? "Message updated." : `Message saved for ${m.recipient}.`);
  };

  const seal = async (id: string) => {
    const msg = messages.find(x => x.id === id);
    if (msg && !msg.recipientEmail) {
      toast.error("Add the recipient's email first (Edit), so the message can be delivered.");
      return;
    }
    const { error } = await tables.messagesToLovedOnes.update(id, {
      status: "sealed", sealed_at: new Date().toISOString(),
    });
    if (error) { toast.error(`Could not seal: ${error.message}`); return; }
    await reload();
    toast.success("Message sealed — it can't be edited until you unseal it.");
  };

  const unseal = async (id: string) => {
    const { error } = await tables.messagesToLovedOnes.update(id, { status: "draft", sealed_at: null });
    if (error) { toast.error(`Could not unseal: ${error.message}`); return; }
    await reload();
    toast.info("Message unsealed and returned to drafts.");
  };

  const remove = async (id: string) => {
    const { error } = await tables.messagesToLovedOnes.remove(id);
    if (error) { toast.error(`Could not delete: ${error.message}`); return; }
    await reload();
    toast.success("Message deleted.");
  };

  const tabs: { id: "all" | Medium; label: string; icon: React.ReactNode; count: number }[] = [
    { id: "all",    label: "All Messages", icon: <Heart size={14} />,    count: messages.length },
    { id: "letter", label: "Letters",      icon: <FileText size={14} />, count: messages.filter(m => m.medium === "letter").length },
    { id: "voice",  label: "Voice",        icon: <Mic size={14} />,      count: messages.filter(m => m.medium === "voice").length },
    { id: "video",  label: "Video",        icon: <Video size={14} />,    count: messages.filter(m => m.medium === "video").length },
  ];

  const kpis = [
    { label: "Total Messages", value: String(messages.length), sub: `For ${new Set(messages.map(m => m.recipient)).size} people`, icon: <Heart size={14} />, dot: ACCENT2 },
    { label: "Sealed", value: String(messages.filter(m => m.status === "sealed").length), sub: "Locked & ready", icon: <Lock size={14} />, dot: POS },
    { label: "Drafts", value: String(messages.filter(m => m.status === "draft").length), sub: "Not yet sealed", icon: <Pencil size={14} />, dot: WARN },
    { label: "Recordings", value: String(messages.filter(m => m.medium !== "letter").length), sub: "Voice & video", icon: <Video size={14} />, dot: NEG },
  ];

  return (
    <div className="fpd-msg">
      <style dangerouslySetInnerHTML={{ __html: MSG_CSS }} />
      <div className="fpd-msg-grain" />

      <div className="wrap">
        {/* ── Hero banner ── */}
        <div className="hbanner">
          <div className="art" style={{ backgroundImage: `linear-gradient(160deg, rgba(91,110,225,0.38), rgba(91,167,214,0.2)), url(${heroMessagesPhoto})` }} />
          <div className="scrim" />
          <div className="hcontent">
            <span className="heyebrow">Words They'll Keep Forever</span>
            <h1>Say what needs saying — <span className="accent">delivered exactly when it should be.</span></h1>
            <p>Letters, voice notes, and videos addressed to the people you love, sealed and delivered on your terms — after your passing, on a date, or every birthday.</p>
            <div className="hactions">
              <button className="hbtn primary" onClick={() => { setEditing(null); setComposing(true); }}>
                <Pencil size={15}/> Write a Message
              </button>
              <button className="hbtn ghost" onClick={() => messagesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
                <Heart size={15}/> View All Messages
              </button>
            </div>
          </div>
        </div>

        {/* ── Header ── */}
        <div className="pg-head">
          <div style={{ minWidth: 0 }}>
            <div className="eyebrow"><Heart size={12} /> Held In Escrow · Released On Trigger</div>
            <h1 className="pg-h1">Messages to Loved Ones</h1>
            <div className="pg-sub">Letters, voice notes and videos addressed to specific people, delivered only when their trigger fires — after your passing, on a chosen date, or every birthday. Sealing a message locks it from edits so it reads exactly as you left it.</div>
          </div>
          <button className="btn-primary" onClick={() => { setEditing(null); setComposing(true); }}>
            <Plus size={15} /> New Message
          </button>
        </div>

        {/* ── KPI ledger ── */}
        <div className="kpi-stack" data-i18n="messages">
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

        {/* ── Tabs + search ── */}
        <div className="card pad" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
          <div className="seg">
            {tabs.map(t => (
              <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
                {t.icon} {t.label} <span className="segcount">{t.count}</span>
              </button>
            ))}
          </div>
          <div className="searchbar">
            <Search size={14} />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search messages…" />
            {query && <button onClick={() => setQuery("")}><X size={13} /></button>}
          </div>
        </div>

        {/* ── Messages grouped by recipient ── */}
        <div ref={messagesRef}>
        {byRecipient.length === 0 ? (
          <div className="card pad empty">
            <div className="empty-ico"><Heart size={22} /></div>
            <div className="empty-title">{query ? "No messages match your search" : "No messages yet"}</div>
            <div className="empty-desc">
              {query
                ? `Nothing found for "${query}". Try a different name or phrase.`
                : "Start with one letter to one person. You can seal it later — nothing is delivered until its trigger fires."}
            </div>
            {!query && (
              <button className="btn-primary" onClick={() => setComposing(true)}>
                <Plus size={15} /> Write your first message
              </button>
            )}
          </div>
        ) : (
          <div className="dlist" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {byRecipient.map(([recipient, msgs]) => (
              <div key={recipient} className="card pad">
                <div className="rgroup-head">
                  <span className="ravatar">{recipient.split(" ").map(w => w[0]).join("").slice(0, 2)}</span>
                  <span className="rname">{recipient}</span>
                  <span className="rrel">{msgs[0].relationship}</span>
                  <span className="tag" style={{ background: `${ACCENT2}1A`, color: "#6FAE8B", marginLeft: "auto" }}>
                    {msgs.length} message{msgs.length === 1 ? "" : "s"}
                  </span>
                </div>

                <div className="mrows">
                  {msgs.map(m => {
                    const mm = MEDIUM_META[m.medium];
                    const tm = TRIGGER_META[m.trigger];
                    const sm = STATUS_META[m.status];
                    const open = expanded === m.id;
                    return (
                      <div key={m.id} className="mrow" style={{ borderColor: open ? `${mm.color}55` : "rgba(255,255,255,0.065)" }}>
                        <button className="mrow-head" onClick={() => setExpanded(open ? null : m.id)}>
                          <div className="mrow-ico" style={{ background: `${mm.color}1A`, color: mm.color }}>
                            {mm.icon}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className="mrow-title">
                              <span translate="no" className="t">{m.title}</span>
                              {m.status === "sealed" && <Lock size={11} color="#FFFFFF" />}
                            </div>
                            <div className="mrow-tags">
                              <span className="tag" style={{ background: `${mm.color}1A`, color: mm.color }}>{mm.label}{m.duration ? ` · ${m.duration}` : ""}</span>
                              <span className="tag" style={{ background: `${tm.color}1A`, color: tm.color }}>{tm.short}{m.triggerDate ? ` · ${fmtTriggerDate(m.triggerDate)}` : ""}</span>
                              <span className="tag" style={{ background: `${sm.color}1A`, color: sm.color }}>{sm.label}</span>
                            </div>
                            {!open && <div translate="no" className="mrow-preview">{m.body}</div>}
                          </div>
                          <span className="mrow-date">{m.created}</span>
                          {open ? <ChevronUp size={16} color={MUTED} /> : <ChevronDown size={16} color={MUTED} />}
                        </button>

                        {open && (
                          <div className="mrow-body">
                            {m.medium !== "letter" && (
                              <div className="mrow-media" style={{ borderColor: `${mm.color}33` }}>
                                {m.mediaUrl ? (
                                  /* A real recording from this session — play the actual media */
                                  <StoredMedia value={m.mediaUrl} video={m.medium === "video"}/>
                                ) : (
                                  /* Saved before recordings were stored, or never recorded */
                                  <div className="flex items-center gap-3">
                                    <div className="flex items-center justify-center rounded-full flex-shrink-0"
                                      style={{ width: 38, height: 38, background: `${mm.color}26`, color: mm.color }}>
                                      <Play size={15} />
                                    </div>
                                    <div style={{ flex: 1 }}>
                                      <div style={{ color: TEXT, fontSize: 15.5 }}>
                                        {mm.label} message · {m.duration}
                                      </div>
                                      <div className="sample-tag">NO RECORDING SAVED — EDIT TO RECORD AGAIN</div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}

                            <div translate="no" className="mrow-text">{m.body}</div>

                            <div className="mrow-foot">
                              <div className="mrow-when">
                                <Clock size={12} />
                                {m.status === "delivered"
                                  ? <>Delivered{m.deliveredAt ? ` on ${new Date(m.deliveredAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : ""}{m.recipientEmail ? ` to ${m.recipientEmail}` : ""}</>
                                  : m.status === "sealed"
                                  ? <>Sealed on {m.sealedOn} · {tm.label.toLowerCase()}{m.recipientEmail ? ` · to ${m.recipientEmail}` : " · no email address"}{m.deliveryError ? " · last delivery failed, we'll retry" : ""}</>
                                  : <>Draft — not sealed, will not be delivered</>}
                              </div>
                              <div className="mrow-actions">
                                {m.status === "draft" ? (
                                  <>
                                    <button className="btn-ghost-sm" style={{ color: MUTED }} onClick={() => { setEditing(m); setComposing(true); }}>
                                      <Pencil size={13} /> Edit
                                    </button>
                                    <button className="btn-ghost-sm" style={{ color: "#D99A6B", background: "rgba(95,190,145,0.1)", borderColor: "rgba(95,190,145,0.2)" }} onClick={() => seal(m.id)}>
                                      <Lock size={13} /> Seal
                                    </button>
                                  </>
                                ) : (
                                  <button className="btn-ghost-sm" style={{ color: WARN, background: "rgba(217,165,94,0.1)", borderColor: "rgba(217,165,94,0.2)" }} onClick={() => unseal(m.id)}>
                                    <Pencil size={13} /> Unseal to Edit
                                  </button>
                                )}
                                <button className="btn-del" title="Delete" onClick={() => remove(m.id)}>
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
        </div>

        {/* ── How delivery works ── */}
        <div className="card pad">
          <div className="sec-title"><span className="tick" />How Delivery Works</div>
          <div className="dgrid2">
            {(Object.keys(TRIGGER_META) as Trigger[]).map(t => {
              const meta = TRIGGER_META[t];
              const n = messages.filter(m => m.trigger === t).length;
              return (
                <div key={t} className="note" style={{ borderColor: `${meta.color}22` }}>
                  <CalendarDays size={16} color={meta.color} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ flex: 1 }}>
                    <div className="nt-title">{meta.label}</div>
                    <div className="nt-desc">
                      {t === "on_passing" && "Released to the named recipient once your passing is verified by FPD and the Legacy Continuation Fee is settled."}
                      {t === "on_date" && "Sent by email on the exact date you choose, whether or not anything has happened to you."}
                      {t === "birthday" && "Sent every year on the recipient's birthday, starting from the year you pick."}
                      {t === "anniversary" && "Sent every year on the anniversary date you set."}
                    </div>
                  </div>
                  <span className="tag" style={{ background: `${meta.color}1A`, color: meta.color }}>{n}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {composing && (
        <ComposeModal
          editing={editing}
          onClose={() => { setComposing(false); setEditing(null); }}
          onSave={save}
        />
      )}
    </div>
  );
}
