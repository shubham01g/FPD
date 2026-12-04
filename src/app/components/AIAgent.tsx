import React, { useState, useRef, useEffect } from "react";
import {
  Send, X, Minimize2, Maximize2, RefreshCw, Plus, Info, ArrowUpRight,
  Compass, Users, DollarSign, Shield, Layers, Star,
  BookOpen, LayoutGrid, Zap, Clock, List,
} from "lucide-react";
import fpdSquareLogo from "../../imports/FPD_mark_square.png";
import heroQAPhoto from "../../imports/ai_hero_qa.webp";
import { FPD_EMAIL } from "../utils/fpdEmails";
import { usePlatform } from "../services/platform";
import { publicApi } from "../services/publicApi";
import { CARLOS_TOPICS, CARLOS_SUGGESTIONS, carlosAnswer, type GuideContext } from "../guides/carlosGuide";

/* ── Royal Vault Blue palette (matched to the redesigned dashboard & calendar) ── */
const TEXT    = "#EFF2F9";
const SOFT    = "#BCC5DA";
const MUTED   = "#A3ADC9";
const FAINT   = "#929CBC";
const ACCENT2 = "#5BA7D6";
const POS     = "#5FBE91";
const PURPLE  = "#7E6BD8";
const GREEN   = "#6FAE8B";

/* Icon-chip tone → colour, identical map to the Dashboard's Chip / Calendar's
   KPI_TONES, so the stat cards read as the same component family. */
const KPI_TONES: Record<string, { bg: string; fg: string }> = {
  sky:    { bg: "linear-gradient(150deg, rgba(91,167,214,0.34), rgba(91,167,214,0.08))",  fg: "#9FD3EE" },
  mint:   { bg: "linear-gradient(150deg, rgba(111,174,139,0.34), rgba(111,174,139,0.08))", fg: "#A9DABC" },
  good:   { bg: "linear-gradient(150deg, rgba(95,190,145,0.30), rgba(95,190,145,0.09))",   fg: "#A9E6C4" },
  violet: { bg: "linear-gradient(150deg, rgba(126,107,216,0.34), rgba(126,107,216,0.08))",  fg: "#C9BFF0" },
};

interface Message { id: string; role: "user"|"agent"; text: string; time: string; }

/* ═══════════════════════════════════════════════════════════════════
   The answers and the keyword rules live in guides/carlosGuide.ts (plain
   TypeScript, covered by guides.test.ts). This file is only the UI.
═══════════════════════════════════════════════════════════════════ */
const KB = CARLOS_TOPICS;

/* Live values for the answers: the plans on sale (GET /public/plans) and the
   fees, add-on prices and support email (GET /public/platform), so Carlos
   can't drift from what checkout charges. Until they load, the answers use
   wording that needs no number. */
interface LivePlan { id: string; name: string; price_monthly: number; price_annual: number; storage_gb: number; max_contacts: number; overage_rate: number; billable: boolean; pass_days?: number | null }
const liveCtx: GuideContext = { supportEmail: FPD_EMAIL.support };
let liveLoaded = false;
async function loadLiveContext() {
  if (liveLoaded) return;
  try {
    const [{ plans }, platform] = await Promise.all([
      publicApi.get<{ plans: LivePlan[] }>("/plans"),
      publicApi.get<{ continuationFee?: { amount: number; months: number }; prices?: { whiteGloveSetup: number | null; whiteGloveSession: number | null; partnerSetup: number | null; drMonthly: number | null; drYearly: number | null }; support?: { email: string } }>("/platform"),
    ]);
    if (platform.support?.email) liveCtx.supportEmail = platform.support.email;
    const gb = (n: number) => (n >= 1024 ? `${n / 1024} TB` : `${n} GB`);
    // Only plans that are sold: there is no free plan (migration 059).
    // Starter (pass_days) is paid once for 14 days and never renews.
    const rows = (plans ?? []).filter(pl => pl.billable && pl.price_monthly > 0).map(pl => pl.pass_days
      ? `| ${pl.name} | $${Number(pl.price_monthly).toFixed(2)} once for ${pl.pass_days} days (no renewal, then choose a plan) | — | ${gb(pl.storage_gb)} | ${pl.max_contacts < 0 ? "Unlimited" : pl.max_contacts} | Stops at ${gb(pl.storage_gb)} |`
      : `| ${pl.name} | $${pl.price_monthly.toFixed(2)} | $${pl.price_annual.toFixed(2)}/yr | ${gb(pl.storage_gb)} | ${pl.max_contacts < 0 ? "Unlimited" : pl.max_contacts} | $${pl.overage_rate.toFixed(2)}/GB |`);
    if (rows.length) liveCtx.plansTable = `| Plan | Monthly | Yearly | Storage | Contacts | Overage |\n|------|---------|--------|---------|----------|---------|\n${rows.join("\n")}`;
    const fee = platform.continuationFee;
    if (fee && fee.amount > 0) { liveCtx.feeAmount = fee.amount; liveCtx.feeMonths = fee.months; }
    const p = platform.prices;
    if (p) {
      liveCtx.wgSetup = p.whiteGloveSetup; liveCtx.wgSession = p.whiteGloveSession;
      liveCtx.partnerFee = p.partnerSetup; liveCtx.drMonthly = p.drMonthly; liveCtx.drYearly = p.drYearly;
    }
    liveLoaded = true;
  } catch { /* keep the wording that needs no live value */ }
}

function getResponse(query: string): string {
  return carlosAnswer(query, liveCtx);
}

/* ── Suggestion chips ───────────────────────────────────────────── */
const SUGGESTIONS = CARLOS_SUGGESTIONS;

/* ── Page-mode side rail: popular questions (each fires the matcher) ─── */
type IconCmp = React.ComponentType<{ size?: number; className?: string }>;
const POPULAR: { q: string; Icon: IconCmp; tone: string }[] = [
  { q: "How do I navigate the platform?",        Icon: Compass,    tone: "sky"    },
  { q: "What is a Legacy Contact?",              Icon: Users,      tone: "violet" },
  { q: "How does the Activate Legacy Access fee work?", Icon: DollarSign, tone: "mint" },
  { q: "How do I set up 2FA?",                   Icon: Shield,     tone: "good"   },
  { q: "What's the difference between plans?",   Icon: Layers,     tone: "sky"    },
  { q: "How does White Glove work?",             Icon: Star,       tone: "violet" },
];

/* ── Page-mode KPI band (mirrors the Dashboard / Calendar stat cards) ── */
/* What the guide really is: a fixed set of written answers, matched by
   keywords. Not AI, not a person, and it never reads the account. */
const STATS: { label: string; value: string; sub: string; Icon: IconCmp; tone: string; dot: string }[] = [
  { label: "Help Topics",    value: String(Object.keys(KB).length - 1), sub: "Written answers", Icon: BookOpen,   tone: "violet", dot: PURPLE  },
  { label: "How It Answers", value: "Guide",   sub: "Matched by keywords",     Icon: LayoutGrid, tone: "sky",    dot: ACCENT2 },
  { label: "Your Data",      value: "Private", sub: "Never read by the guide", Icon: Zap,        tone: "mint",   dot: GREEN   },
  { label: "Need a Person?", value: "Email",   sub: "Support answers",         Icon: Clock,      tone: "good",   dot: POS     },
];

/* ── Markdown renderer — styled through the scoped .fpd-ai classes ───
   The knowledge base is authored with decorative emoji + markdown. To keep the
   assistant reading as one professional product with the rest of the portal,
   the renderer (presentation only — KB text is never mutated) strips the
   emoji and re-expresses each line in the design system's vocabulary:
   mono section eyebrows, accent-marker feature rows, and clean body copy. */
const EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}‍️]/gu;
const stripEmoji = (s: string) => s.replace(EMOJI_RE, "").replace(/\s{2,}/g, " ").trim();

/** Strip emoji, then render **bold** spans inside a line of copy. */
function renderInline(raw: string): React.ReactNode {
  const parts = stripEmoji(raw).split(/\*\*([^*]+)\*\*/g);
  return parts.map((p, j) => (j % 2 === 1 ? <strong key={j}>{p}</strong> : p));
}

function renderMarkdown(text: string) {
  return text.split("\n").map((line, i) => {
    // Table rows
    if (line.startsWith("| ")) {
      if (line.includes("---")) return null;
      const cells = line.split("|").filter(c => c.trim());
      return (
        <div key={i} className="md-tr">
          {cells.map((cell,j) => (
            <span key={j} style={{ color: j===0 ? TEXT : MUTED, fontWeight: j===0 ? 600 : 400 }}>
              {stripEmoji(cell.trim().replace(/\*\*/g,""))}
            </span>
          ))}
        </div>
      );
    }

    // Feature rows:  <emoji> **Term** — description
    const feat = line.match(/^\s*[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}‍️]+\s*\*\*(.+?)\*\*\s*[—–:-]?\s*(.*)$/u);
    if (feat) {
      const term = stripEmoji(feat[1]);
      const rest = stripEmoji(feat[2]);
      return (
        <div key={i} className="md-feat">
          <span className="fdot" />
          <span className="ftext">
            <span className="fterm">{term}</span>
            {rest ? <span className="fdesc"> — {rest}</span> : null}
          </span>
        </div>
      );
    }

    // Bullets
    if (line.startsWith("• ") || line.startsWith("* ")) {
      return <div key={i} className="md-li"><span className="b" />{<span>{renderInline(line.slice(2))}</span>}</div>;
    }

    // Section eyebrow:  a line that is only **Bold**
    const head = line.match(/^\s*\*\*(.+?)\*\*\s*$/);
    if (head) return <div key={i} className="md-eyebrow">{stripEmoji(head[1])}</div>;

    // Blank lines collapse into spacing handled by the flex gap
    if (line.trim() === "") return null;

    // Body copy
    return <p key={i} className="md-p">{renderInline(line)}</p>;
  }).filter(Boolean);
}

function TypingIndicator() {
  return (
    <div className="typing">
      {[0,1,2].map(i => <span key={i} className="dot" style={{ animationDelay:`${i*0.18}s` }} />)}
    </div>
  );
}

/* Whisper-fine matte grain (data-URI so nothing loads over the network). */
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

/* All styling scoped under .fpd-ai so nothing else in the app is affected. */
const AI_CSS = `
.fpd-ai *{box-sizing:border-box;}
.fpd-ai.page{position:relative;min-height:100%;padding:22px;box-sizing:border-box;background:radial-gradient(1200px 460px at 60% -140px,rgba(91,110,225,0.10),transparent 70%);}
.fpd-ai .grain{position:absolute;inset:0;z-index:0;pointer-events:none;opacity:.03;mix-blend-mode:overlay;background-image:${GRAIN};}

/* launcher circle */
.fpd-ai-launch{position:fixed;bottom:96px;right:24px;z-index:50;display:inline-flex;align-items:center;justify-content:center;width:58px;height:58px;padding:0;border-radius:50%;border:1px solid rgba(255,255,255,0.08);background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;cursor:pointer;box-shadow:0 14px 34px -12px rgba(91,110,225,0.8),inset 0 1px 0 rgba(255,255,255,0.08);transition:transform .18s,filter .18s;}
.fpd-ai-launch:hover{transform:translateY(-2px);filter:brightness(1.06);}

/* panel shell */
.fpd-ai .panel{position:relative;z-index:1;display:flex;flex-direction:column;overflow:hidden;background:linear-gradient(180deg,#0D1421 0%,#0A0F1A 100%);border:1px solid rgba(255,255,255,0.08);box-shadow:inset 0 1px 0 rgba(255,255,255,0.035),0 24px 60px -24px rgba(0,0,0,0.85);}
.fpd-ai .panel.floating{position:fixed;bottom:96px;right:24px;z-index:50;width:400px;max-width:calc(100vw - 32px);max-height:calc(100vh - 116px);border-radius:16px;}
@media (max-width:430px){
  .fpd-ai .panel.floating{right:16px;left:16px;bottom:calc(84px + env(safe-area-inset-bottom));width:auto;max-width:none;max-height:calc(100dvh - 104px);}
  .fpd-ai-launch{right:16px;bottom:calc(80px + env(safe-area-inset-bottom));width:50px;height:50px;}
}

/* header */
.fpd-ai .hd{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;flex-shrink:0;background:linear-gradient(120deg,#111A2C 0%,#0B1220 60%,#0C1322 100%);border-bottom:1px solid rgba(91,110,225,0.16);}
.fpd-ai .hd-l{display:flex;align-items:center;gap:11px;min-width:0;}
.fpd-ai .hd-logo{width:34px;height:34px;border-radius:99px;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:rgba(91,110,225,0.12);border:1px solid rgba(91,110,225,0.3);box-shadow:inset 0 1px 0 rgba(255,255,255,0.05);}
.fpd-ai .hd-logo img{width:22px;height:22px;border-radius:5px;object-fit:contain;}
.fpd-ai .hd-eyebrow{font-size:11px;font-weight:600;color:${MUTED};}
.fpd-ai .hd-title{font-family:var(--font-display);font-size:17.5px;font-weight:600;color:${TEXT};letter-spacing:-0.01em;line-height:1.1;margin-top:2px;}
.fpd-ai .hd-status{display:flex;align-items:center;gap:6px;margin-top:4px;}
.fpd-ai .hd-status .d{width:6px;height:6px;border-radius:50%;background:${POS};box-shadow:0 0 8px ${POS};animation:fpd-ai-pulse 2.2s ease-in-out infinite;}
.fpd-ai .hd-status span{font-family:var(--font-mono);font-size:12px;color:${MUTED};letter-spacing:0.02em;}
.fpd-ai .hd-r{display:flex;align-items:center;gap:5px;flex-shrink:0;}
.fpd-ai .icon-btn{width:28px;height:28px;border-radius:16px;display:inline-flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);color:${MUTED};cursor:pointer;transition:color .18s,border-color .18s,background .18s;}
.fpd-ai .icon-btn:hover{color:#FFFFFF;border-color:rgba(91,110,225,0.4);background:rgba(91,110,225,0.08);}

/* ── Page chrome (mirrors the Dashboard / Calendar layout) ── */
.fpd-ai .wrap{max-width:1320px;margin:0 auto;display:flex;flex-direction:column;gap:16px;position:relative;z-index:1;}
.fpd-ai .pg-head{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap;flex-shrink:0;}
.fpd-ai .eyebrow{font-size:12.5px;font-weight:600;color:${MUTED};display:flex;align-items:center;gap:7px;}
.fpd-ai .pg-h1{font-size:30px;color:${TEXT};font-weight:600;margin:9px 0 5px;letter-spacing:-0.02em;font-family:var(--font-display);}
.fpd-ai .pg-sub{color:${MUTED};font-size:16px;max-width:680px;line-height:1.6;}
.fpd-ai .head-r{display:flex;align-items:center;gap:10px;flex-shrink:0;}
.fpd-ai .btn-new{display:inline-flex;align-items:center;gap:7px;padding:10px 17px;border-radius:99px;background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;font-size:15.5px;font-weight:600;box-shadow:0 8px 20px -8px rgba(91,110,225,0.7),inset 0 1px 0 rgba(255,255,255,0.035);border:none;cursor:pointer;font-family:var(--font-body);transition:filter .18s,transform .18s;}
.fpd-ai .btn-new:hover{filter:brightness(1.08);transform:translateY(-1px);}

/* photo hero banner — same full-bleed treatment as the Dashboard's hero,
   tinted toward the brand palette via background-blend-mode so it reads as
   one system rather than a flat stock photo. Hover zooms the art only. */
.fpd-ai .hbanner{position:relative;overflow:hidden;border-radius:22px;min-height:220px;display:flex;align-items:stretch;background:#0A0F1A;border:1px solid rgba(255,255,255,0.06);isolation:isolate;flex-shrink:0;}
.fpd-ai .hbanner .art{position:absolute;inset:-6%;z-index:0;transition:transform .7s cubic-bezier(.16,1,.3,1);transform:scale(1);pointer-events:none;background-size:cover;background-position:center;background-blend-mode:color;}
.fpd-ai .hbanner:hover .art{transform:scale(1.08);}
.fpd-ai .hbanner .scrim{position:absolute;inset:0;z-index:1;background:linear-gradient(100deg,#070A12 0%,rgba(7,10,18,0.94) 32%,rgba(7,10,18,0.58) 60%,rgba(7,10,18,0.18) 100%);pointer-events:none;}
.fpd-ai .hbanner .hcontent{position:relative;z-index:2;padding:30px 34px;display:flex;flex-direction:column;justify-content:center;max-width:480px;}
.fpd-ai .hbanner .heyebrow{display:inline-flex;align-items:center;gap:8px;align-self:flex-start;padding:6px 13px;border-radius:99px;background:rgba(91,110,225,0.14);border:1px solid rgba(91,110,225,0.36);color:#AEB9F5;font-size:12.5px;font-weight:700;letter-spacing:0.13em;text-transform:uppercase;margin-bottom:14px;font-family:var(--font-mono);}
.fpd-ai .hbanner h1{font-family:var(--font-display);font-size:36.5px;font-weight:700;line-height:1.14;letter-spacing:-0.02em;margin:0 0 10px;color:${TEXT};}
.fpd-ai .hbanner h1 .accent{background:linear-gradient(90deg,${ACCENT2},${GREEN});-webkit-background-clip:text;background-clip:text;color:transparent;}
.fpd-ai .hbanner p{color:${SOFT};font-size:17px;line-height:1.6;max-width:400px;margin:0 0 20px;}
.fpd-ai .hbanner .hactions{display:flex;gap:10px;flex-wrap:wrap;}
.fpd-ai .hbanner .hbtn{display:inline-flex;align-items:center;gap:8px;padding:11px 18px;border-radius:99px;font-size:15.5px;font-weight:700;cursor:pointer;font-family:var(--font-body);border:none;transition:transform .18s,filter .18s;}
.fpd-ai .hbanner .hbtn:hover{transform:translateY(-1px);}
.fpd-ai .hbanner .hbtn.primary{background:linear-gradient(180deg,${PURPLE},#5B6EE1);color:#fff;box-shadow:0 14px 30px -12px rgba(91,110,225,0.75),inset 0 1px 0 rgba(255,255,255,0.18);}
.fpd-ai .hbanner .hbtn.ghost{background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.16);color:#fff;}
.fpd-ai .hbanner .hbtn.ghost:hover{background:rgba(255,255,255,0.1);}
@media (max-width:640px){.fpd-ai .hbanner{min-height:auto;} .fpd-ai .hbanner .hcontent{padding:24px 22px;max-width:none;} .fpd-ai .hbanner h1{font-size:29px;}}

/* page cards */
.fpd-ai .card{background:#101728;border:1px solid rgba(255,255,255,0.06);border-radius:22px;}
.fpd-ai .card.pad{padding:20px;}
.fpd-ai .sec-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;}
.fpd-ai .sec-title{font-size:17.5px;font-weight:600;color:${TEXT};display:flex;align-items:center;gap:10px;font-family:var(--font-display);letter-spacing:-0.01em;}
.fpd-ai .sec-title .tick{width:3px;height:14px;border-radius:2px;background:linear-gradient(180deg,${ACCENT2},#5B6EE1);}

/* KPI band — individual chip cards, same kpi-mini pattern as the Dashboard
   and Calendar (flat card, Chip-style icon, hover lift), replacing the old
   4-column bordered ledger so all three pages share one stat-card language. */
.fpd-ai .kpi-stack{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;flex-shrink:0;}
.fpd-ai .kpi-mini{display:flex;align-items:flex-start;gap:14px;padding:20px 18px;border-radius:18px;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.06);transition:background .15s,border-color .15s,transform .15s;}
.fpd-ai .kpi-mini:hover{background:#101728;border-color:rgba(255,255,255,0.13);transform:translateY(-1px);}
.fpd-ai .kpi-mini-ico{width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;flex-shrink:0;box-shadow:inset 0 1px 0 rgba(255,255,255,0.08);}
.fpd-ai .kpi-mini-txt{flex:1;min-width:0;}
.fpd-ai .kpi-mini-val{font-family:var(--font-display);font-size:27.5px;font-weight:700;color:${TEXT};line-height:1.15;letter-spacing:-0.01em;font-variant-numeric:tabular-nums;}
.fpd-ai .kpi-mini-lbl{font-size:14.5px;color:${MUTED};margin-top:4px;}
.fpd-ai .kpi-mini-sub{font-size:14px;color:${SOFT};margin-top:5px;display:flex;align-items:center;gap:6px;}
.fpd-ai .kpi-mini-sub .dt{width:5px;height:5px;border-radius:50%;flex-shrink:0;}

/* AI hero — the same themed-hero component as the Calendar's real cal-hero
   (gradient glow pair, grid overlay, watermark mark, eyebrow/heading/
   subtitle/action-pair, "next up"-style real-content row), carrying AI
   Assistant content instead of a calendar day. */

/* bento */
.fpd-ai .bento{display:grid;grid-template-columns:minmax(0,1.62fr) minmax(0,1fr);gap:16px;align-items:start;}
.fpd-ai .col{display:flex;flex-direction:column;gap:16px;min-width:0;}

/* chat card (page mode) */
.fpd-ai .chatcard{display:flex;flex-direction:column;height:620px;overflow:hidden;}
.fpd-ai .chat-hd{display:flex;align-items:center;justify-content:space-between;padding:15px 18px;border-bottom:1px solid rgba(255,255,255,0.08);flex-shrink:0;}
.fpd-ai .chat-status{display:flex;align-items:center;gap:6px;font-family:var(--font-mono);font-size:12.5px;color:${MUTED};}
.fpd-ai .chat-status .d{width:6px;height:6px;border-radius:50%;background:${POS};box-shadow:0 0 8px ${POS};animation:fpd-ai-pulse 2.2s ease-in-out infinite;}

/* topic rows — same Quick Actions pattern as the Dashboard: flat row, Chip
   icon, hover background + indent, instead of a bordered pill row. */
.fpd-ai .qrow{display:flex;align-items:center;gap:14px;width:100%;text-align:left;padding:11px 9px;border-radius:14px;background:none;border:none;cursor:pointer;font-family:var(--font-body);color:inherit;transition:background .15s,padding-left .15s;}
.fpd-ai .qrow:hover{background:#101728;padding-left:11px;}
.fpd-ai .qrow .qico{width:32px;height:32px;border-radius:12px;flex-shrink:0;display:flex;align-items:center;justify-content:center;box-shadow:inset 0 1px 0 rgba(255,255,255,0.05);}
.fpd-ai .qrow .qtxt{flex:1;font-size:15.5px;color:${SOFT};font-weight:500;line-height:1.4;}
.fpd-ai .qrow .qarr{color:${FAINT};flex-shrink:0;transition:color .15s,transform .15s;}
.fpd-ai .qrow:hover .qarr{color:#6FAE8B;transform:translateX(2px);}

/* footnote */
.fpd-ai .foot{display:flex;align-items:flex-start;gap:12px;padding:15px 18px;border-radius:16px;background:rgba(91,110,225,0.05);border:1px solid rgba(91,110,225,0.16);}
.fpd-ai .foot .ft{color:${MUTED};font-size:15px;line-height:1.7;}
.fpd-ai .foot .ft b{color:${SOFT};font-weight:600;}

/* message stream */
.fpd-ai .msgs{flex:1;min-height:0;overflow-y:auto;padding:18px 16px;display:flex;flex-direction:column;gap:14px;background:radial-gradient(900px 300px at 50% -60px,rgba(91,110,225,0.05),transparent 70%);}
.fpd-ai .row{display:flex;}
.fpd-ai .row.user{justify-content:flex-end;}
.fpd-ai .row.agent{justify-content:flex-start;}
.fpd-ai .bubble{max-width:88%;padding:11px 14px;border-radius:18px;}
.fpd-ai .bubble.agent{background:linear-gradient(180deg,#111A2C,#0C1322);border:1px solid rgba(255,255,255,0.08);border-top-left-radius:5px;box-shadow:0 6px 20px -12px rgba(0,0,0,0.7);}
.fpd-ai .bubble.agent > div{display:flex;flex-direction:column;gap:0;}
.fpd-ai .bubble.user{background:linear-gradient(180deg,#7E6BD8,#5B6EE1);border-top-right-radius:5px;box-shadow:0 8px 20px -10px rgba(91,110,225,0.7);}
.fpd-ai .bubble.user p{color:#fff;font-size:16px;line-height:1.55;}
.fpd-ai .btime{font-family:var(--font-mono);font-size:11px;margin-top:6px;text-align:right;}
.fpd-ai .bubble.user .btime{color:rgba(255,255,255,0.75);}
.fpd-ai .bubble.agent .btime{color:${FAINT};}

/* markdown atoms */
.fpd-ai .md-p{color:${SOFT};font-size:16px;line-height:1.7;margin:2px 0;font-family:var(--font-body);}
.fpd-ai .md-p strong{color:${TEXT};font-weight:600;}
.fpd-ai .md-eyebrow{font-size:12px;font-weight:600;color:${MUTED};margin:15px 0 7px;}
.fpd-ai .md-eyebrow:first-child{margin-top:0;}
.fpd-ai .md-feat{display:flex;gap:10px;align-items:flex-start;margin:6px 0;font-family:var(--font-body);}
.fpd-ai .md-feat .fdot{width:6px;height:6px;border-radius:2px;margin-top:6px;flex-shrink:0;background:linear-gradient(180deg,${ACCENT2},#5B6EE1);}
.fpd-ai .md-feat .ftext{font-size:16px;line-height:1.6;}
.fpd-ai .md-feat .fterm{color:${TEXT};font-weight:600;}
.fpd-ai .md-feat .fdesc{color:${MUTED};}
.fpd-ai .md-li{display:flex;align-items:flex-start;gap:9px;font-size:16px;color:${SOFT};line-height:1.6;margin:2px 0;font-family:var(--font-body);}
.fpd-ai .md-li .b{width:5px;height:5px;border-radius:50%;margin-top:7px;flex-shrink:0;background:${ACCENT2};}
.fpd-ai .md-li strong{color:${TEXT};font-weight:600;}
.fpd-ai .md-tr{display:flex;gap:10px;flex-wrap:wrap;padding:2px 0;}
.fpd-ai .md-tr span{font-family:var(--font-mono);font-size:14px;min-width:64px;}

/* typing */
.fpd-ai .typing{display:inline-flex;gap:5px;align-items:center;padding:13px 16px;background:linear-gradient(180deg,#111A2C,#0C1322);border:1px solid rgba(255,255,255,0.08);border-radius:18px;border-top-left-radius:5px;width:fit-content;}
.fpd-ai .typing .dot{width:7px;height:7px;border-radius:50%;background:${ACCENT2};animation:fpd-ai-bounce 1.4s ease-in-out infinite;}
@keyframes fpd-ai-bounce{0%,60%,100%{opacity:.35;transform:translateY(0);}30%{opacity:1;transform:translateY(-3px);}}
@keyframes fpd-ai-pulse{0%,100%{opacity:1;}50%{opacity:.4;}}

/* suggestion rail */
.fpd-ai .sugg{display:flex;gap:8px;overflow-x:auto;padding:12px 16px;flex-shrink:0;border-top:1px solid rgba(255,255,255,0.08);scrollbar-width:none;}
.fpd-ai .sugg::-webkit-scrollbar{display:none;}
.fpd-ai .sugg .flabel{font-family:var(--font-mono);font-size:11px;letter-spacing:0.14em;color:${FAINT};align-self:center;flex-shrink:0;text-transform:uppercase;}
.fpd-ai .chip{white-space:nowrap;flex-shrink:0;padding:7px 13px;border-radius:99px;font-size:15px;font-weight:600;font-family:var(--font-body);cursor:pointer;color:#6FAE8B;background:rgba(91,110,225,0.10);border:1px solid rgba(91,110,225,0.28);transition:background .16s,border-color .16s;}
.fpd-ai .chip:hover{background:rgba(91,110,225,0.18);border-color:rgba(91,110,225,0.45);}

/* input bar */
.fpd-ai .inbar{display:flex;gap:9px;padding:14px 16px;flex-shrink:0;border-top:1px solid rgba(255,255,255,0.08);background:linear-gradient(180deg,#0C1322,#0A0F1A);}
.fpd-ai .inbar input{flex:1;min-width:0;background:#0F1624;border:1px solid rgba(255,255,255,0.08);border-radius:16px;padding:10px 14px;font-size:16px;color:${TEXT};outline:none;font-family:var(--font-body);transition:border-color .18s,box-shadow .18s;}
.fpd-ai .inbar input::placeholder{color:${FAINT};}
.fpd-ai .inbar input:focus{border-color:rgba(91,110,225,0.5);box-shadow:0 0 0 3px rgba(91,110,225,0.12);}
.fpd-ai .send{width:40px;height:40px;flex-shrink:0;border-radius:16px;display:inline-flex;align-items:center;justify-content:center;border:none;transition:filter .18s,transform .18s;}
.fpd-ai .send.on{background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;cursor:pointer;box-shadow:0 8px 20px -8px rgba(91,110,225,0.7);}
.fpd-ai .send.on:hover{filter:brightness(1.08);transform:translateY(-1px);}
.fpd-ai .send.off{background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);color:${FAINT};cursor:default;}

@media (max-width:1024px){
  .fpd-ai .bento{grid-template-columns:1fr;}
  .fpd-ai .chatcard{height:560px;}
  .fpd-ai .kpi-stack{grid-template-columns:1fr 1fr;}
}
@media (max-width:430px){
  .fpd-ai .kpi-stack{grid-template-columns:1fr;}
}
@media (prefers-reduced-motion:reduce){
  .fpd-ai .typing .dot,.fpd-ai .hd-status .d,.fpd-ai .chat-status .d,.fpd-ai-launch,.fpd-ai .send.on{animation:none!important;transition:none!important;}
  .fpd-ai .kpi-mini,.fpd-ai .qrow,.fpd-ai .hbtn{transition:none!important;}
}
`;

/* ═══════════════════════════════════════════════════════════════════
   MAIN COMPONENT
═══════════════════════════════════════════════════════════════════ */
export function AIAgent({ pageMode = false }: { pageMode?: boolean }) {
  useEffect(() => { void loadLiveContext(); }, []);
  const { support: platformSupport } = usePlatform();
  const [open, setOpen] = useState(pageMode);
  const [minimized, setMinimized] = useState(false);
  const [messages, setMessages] = useState<Message[]>([{
    id:"init", role:"agent",
    text: KB["default"],
    time: new Date().toLocaleTimeString("en-US",{hour:"2-digit",minute:"2-digit"}),
  }]);
  const [input, setInput] = useState("");
  const typing = false;   // answers are instant; kept for the indicator markup
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popularRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior:"smooth" }); }, [messages, typing]);

  const reset = () => {
    setMessages([{ id:"init", role:"agent", text:KB["default"], time:new Date().toLocaleTimeString("en-US",{hour:"2-digit",minute:"2-digit"}) }]);
  };

  const send = (text: string) => {
    if (!text.trim()) return;
    const time = new Date().toLocaleTimeString("en-US",{hour:"2-digit",minute:"2-digit"});
    setMessages(prev => [...prev, { id:Date.now().toString(), role:"user", text, time }]);
    setInput("");
    // Answers come from the built-in guide, so they're shown straight away.
    setMessages(prev => [...prev, { id:(Date.now()+1).toString(), role:"agent", text:getResponse(text), time }]);
  };

  /* ── Shared conversation pieces (used by both page and floating modes) ── */
  const messagesEl = (
    <div className="msgs">
      {messages.map(msg => (
        <div key={msg.id} className={`row ${msg.role}`}>
          <div className={`bubble ${msg.role}`}>
            {msg.role==="agent"
              ? <div>{renderMarkdown(msg.text)}</div>
              : <p>{msg.text}</p>}
            <div className="btime">{msg.time}</div>
          </div>
        </div>
      ))}
      {typing && <div className="row agent"><TypingIndicator/></div>}
      <div ref={endRef}/>
    </div>
  );

  const inputEl = (
    <div className="inbar">
      <input ref={inputRef} value={input} onChange={e=>setInput(e.target.value)}
        onKeyDown={e=>e.key==="Enter"&&send(input)}
        placeholder="Ask anything about Final Pass Down…"/>
      <button onClick={()=>send(input)} disabled={!input.trim()}
        className={`send ${input.trim() ? "on" : "off"}`}>
        <Send size={16}/>
      </button>
    </div>
  );

  /* ═══ Page mode — full estate-platform page, matched to Dashboard & Calendar ═══ */
  if (pageMode) {
    return (
      <div className="fpd-ai page">
        <style dangerouslySetInnerHTML={{ __html: AI_CSS }} />
        <div className="grain" />

        <div className="wrap">
          {/* Hero banner */}
          <div className="hbanner">
            <div className="art" style={{ backgroundImage: `linear-gradient(160deg, rgba(91,110,225,0.38), rgba(111,174,139,0.2)), url(${heroQAPhoto})` }} />
            <div className="scrim" />
            <div className="hcontent">
              <span className="heyebrow">Help Guide</span>
              <h1>How Final Pass Down <span className="accent">works, explained.</span></h1>
              <p>A built-in guide to every section, fee, and feature. Ask a question and Carlos finds the matching answer.</p>
              <div className="hactions">
                <button className="hbtn primary" onClick={() => inputRef.current?.focus()}>
                  <Send size={15} /> Start a Conversation
                </button>
                <button className="hbtn ghost" onClick={() => popularRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })}>
                  <List size={15} /> See Popular Questions
                </button>
              </div>
            </div>
          </div>

          {/* Header */}
          <div className="pg-head">
            <div style={{ minWidth:0 }}>
              <div className="eyebrow"><BookOpen size={12}/> Help Guide · Written Answers</div>
              <h1 className="pg-h1">Ask Carlos</h1>
              <div className="pg-sub">
                A guide to Final Pass Down. Ask about any section, contact type, the Activate Legacy Access
                fee, security, plans, or how to get something done. Carlos answers from a written guide, not
                from your account, and isn't a person or an AI.
              </div>
            </div>
            <div className="head-r">
              <button className="btn-new" onClick={reset}><Plus size={14}/> New conversation</button>
            </div>
          </div>

          {/* KPI band */}
          <div className="kpi-stack">
            {STATS.map(s => {
              const tone = KPI_TONES[s.tone] ?? KPI_TONES.sky;
              return (
                <div key={s.label} className="kpi-mini">
                  <span className="kpi-mini-ico" style={{ background: tone.bg, color: tone.fg }}><s.Icon size={18}/></span>
                  <div className="kpi-mini-txt">
                    <div className="kpi-mini-val">{s.value}</div>
                    <div className="kpi-mini-lbl">{s.label}</div>
                    <div className="kpi-mini-sub"><span className="dt" style={{ background: s.dot }}/>{s.sub}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bento — conversation + side rail */}
          <div className="bento">
            <div className="card chatcard">
              <div className="chat-hd">
                <h3 className="sec-title"><span className="tick"/>Conversation</h3>
                <div className="chat-status"><span className="d"/> Help guide</div>
              </div>
              {messagesEl}
              {inputEl}
            </div>

            <div className="col">
              <div className="card pad" ref={popularRef}>
                <div className="sec-head">
                  <h3 className="sec-title"><span className="tick"/>Popular Questions</h3>
                </div>
                {POPULAR.map(p => {
                  const tone = KPI_TONES[p.tone] ?? KPI_TONES.sky;
                  return (
                    <button key={p.q} className="qrow" onClick={() => send(p.q)}>
                      <span className="qico" style={{ background: tone.bg, color: tone.fg }}><p.Icon size={15}/></span>
                      <span className="qtxt">{p.q}</span>
                      <ArrowUpRight size={15} className="qarr"/>
                    </button>
                  );
                })}
              </div>

              <div className="foot">
                <Info size={16} color="#FFFFFF" style={{ flexShrink:0, marginTop:1 }}/>
                <div className="ft">
                  <b>Carlos is a written help guide.</b> It explains features and points you to the right
                  section. It can't see or change your data. For account-specific help, contact{" "}
                  <b>{platformSupport.email || FPD_EMAIL.support}</b>.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ═══ Floating widget mode ═══ */
  if (!open) return (
    <>
      <style dangerouslySetInnerHTML={{ __html: AI_CSS }} />
      <button className="fpd-ai-launch" onClick={() => setOpen(true)} title="Ask Carlos" aria-label="Ask Carlos">
        <BookOpen size={22}/>
      </button>
    </>
  );

  return (
    <div className="fpd-ai">
      <style dangerouslySetInnerHTML={{ __html: AI_CSS }} />

      <div className="panel floating" style={minimized ? { height:"auto" } : undefined}>
        {/* Header */}
        <div className="hd">
          <div className="hd-l">
            <div className="hd-logo"><img src={fpdSquareLogo} alt="FPD"/></div>
            <div style={{ minWidth:0 }}>
              <div className="hd-eyebrow">Final Pass Down</div>
              <div className="hd-title">Carlos</div>
              <div className="hd-status">
                <span className="d"/>
                <span>Help guide · written answers</span>
              </div>
            </div>
          </div>
          <div className="hd-r">
            <button className="icon-btn" onClick={reset} title="Reset conversation"><RefreshCw size={13}/></button>
            <button className="icon-btn" onClick={() => setMinimized(m=>!m)} title={minimized ? "Expand" : "Minimize"}>{minimized ? <Maximize2 size={13}/> : <Minimize2 size={13}/>}</button>
            <button className="icon-btn" onClick={() => setOpen(false)} title="Close"><X size={14}/></button>
          </div>
        </div>

        {!minimized && (
          <>
            {messagesEl}
            <div className="sugg">
              <span className="flabel">Try</span>
              {SUGGESTIONS.map(s => (
                <button key={s} className="chip" onClick={() => send(s)}>{s}</button>
              ))}
            </div>
            {inputEl}
          </>
        )}
      </div>
    </div>
  );
}
