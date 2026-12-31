import React, { useState, useRef, useEffect } from "react";
import {
  User, Mail, Phone, Camera, Lock, Shield, CheckCircle,
  Eye, EyeOff, MessageSquare, Key, Bell, Save, AlertCircle,
  Smartphone, FileText, Zap, X
} from "lucide-react";
import { toast } from "sonner";
import { useDemo } from "../context/DemoContext";
import { useAuth } from "../context/AuthContext";
import { db, supabase } from "../services/supabase";
import { requestEmailChange, changePassword as changePasswordOnServer } from "../services/auth";
import { prepareImage } from "../utils/imageInput";
import { StoredImage } from "./StoredImage";
import { isPushSupported, hasActivePushSubscription, subscribeToPush, unsubscribeFromPush } from "../services/push";
import {
  type TwoFAMethod, type TwoFactorState,
  getTwoFactorState, startEmailCode, disableTwoFactor, regenerateBackupCodes,
} from "../services/twoFactor";
import { TwoFactorEnrollModal } from "./twofa/TwoFactorEnrollModal";
import { IdentityStatusCard } from "./identity/IdentityStatusCard";
import { birthdateProblem } from "../utils/age";
import heroAccountPhoto from "../../imports/accountsettings_hero_photo_v2.webp";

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

type SettingsTab = "profile" | "security" | "encryption" | "notifications";

/* About You (optional) — feed the admin Analytics geography and relationship panels. */
const US_STATES = [
  "Alabama","Alaska","Arizona","Arkansas","California","Colorado","Connecticut","Delaware","District of Columbia","Florida",
  "Georgia","Hawaii","Idaho","Illinois","Indiana","Iowa","Kansas","Kentucky","Louisiana","Maine","Maryland","Massachusetts",
  "Michigan","Minnesota","Mississippi","Missouri","Montana","Nebraska","Nevada","New Hampshire","New Jersey","New Mexico",
  "New York","North Carolina","North Dakota","Ohio","Oklahoma","Oregon","Pennsylvania","Puerto Rico","Rhode Island",
  "South Carolina","South Dakota","Tennessee","Texas","Utah","Vermont","Virginia","Washington","West Virginia","Wisconsin","Wyoming",
];
const RELATIONSHIP_OPTIONS = [
  { id: "married_partnered", label: "Married / Partnered" },
  { id: "single", label: "Single" },
  { id: "divorced_separated", label: "Divorced / Separated" },
  { id: "widowed", label: "Widowed" },
  { id: "prefer_not_to_say", label: "Prefer not to say" },
];

const TAB_ICONS: Record<SettingsTab, React.ReactNode> = {
  profile:      <User size={14}/>,
  security:     <Shield size={14}/>,
  encryption:   <Lock size={14}/>,
  notifications:<Bell size={14}/>,
};

/* Whisper-fine matte grain (data-URI so nothing loads over the network). */
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

/* All styling scoped under .fpd-acct so nothing else in the app is affected. */
const ACCT_CSS = `
.fpd-acct{position:relative;min-height:100%;background:radial-gradient(1200px 460px at 60% -140px,rgba(91,110,225,0.10),transparent 70%);}
.fpd-acct *{box-sizing:border-box;}
.fpd-acct-grain{position:absolute;inset:0;z-index:0;pointer-events:none;opacity:.03;mix-blend-mode:overlay;background-image:${GRAIN};}
.fpd-acct .wrap{max-width:1240px;margin:0 auto;padding:24px 30px 42px;display:flex;flex-direction:column;gap:18px;position:relative;z-index:1;}

/* photo hero banner — same full-bleed treatment as the Dashboard's hero,
   tinted toward the brand palette via background-blend-mode so it reads as
   one system rather than a flat stock photo. Hover zooms the art only. */
.fpd-acct .hbanner{position:relative;overflow:hidden;border-radius:22px;min-height:220px;display:flex;align-items:stretch;background:#0A0F1A;border:1px solid rgba(255,255,255,0.06);isolation:isolate;flex-shrink:0;}
.fpd-acct .hbanner .art{position:absolute;inset:-6%;z-index:0;transition:transform .7s cubic-bezier(.16,1,.3,1);transform:scale(1);pointer-events:none;background-size:cover;background-position:center;background-blend-mode:color;}
.fpd-acct .hbanner:hover .art{transform:scale(1.08);}
.fpd-acct .hbanner .scrim{position:absolute;inset:0;z-index:1;background:linear-gradient(100deg,#070A12 0%,rgba(7,10,18,0.94) 32%,rgba(7,10,18,0.58) 60%,rgba(7,10,18,0.18) 100%);pointer-events:none;}
.fpd-acct .hbanner .hcontent{position:relative;z-index:2;padding:30px 34px;display:flex;flex-direction:column;justify-content:center;max-width:480px;}
.fpd-acct .hbanner .heyebrow{display:inline-flex;align-items:center;gap:8px;align-self:flex-start;padding:6px 13px;border-radius:99px;background:rgba(91,110,225,0.14);border:1px solid rgba(91,110,225,0.36);color:#AEB9F5;font-size:12.5px;font-weight:700;letter-spacing:0.13em;text-transform:uppercase;margin-bottom:14px;font-family:var(--font-mono);}
.fpd-acct .hbanner h1{font-family:var(--font-display);font-size:36.5px;font-weight:700;line-height:1.14;letter-spacing:-0.02em;margin:0 0 10px;color:${TEXT};}
.fpd-acct .hbanner h1 .accent{background:linear-gradient(90deg,${ACCENT2},${ACCENT});-webkit-background-clip:text;background-clip:text;color:transparent;}
.fpd-acct .hbanner p{color:${SOFT};font-size:17px;line-height:1.6;max-width:400px;margin:0 0 20px;}
.fpd-acct .hbanner .hactions{display:flex;gap:10px;flex-wrap:wrap;}
.fpd-acct .hbanner .hbtn{display:inline-flex;align-items:center;gap:8px;padding:11px 18px;border-radius:99px;font-size:15.5px;font-weight:700;cursor:pointer;font-family:var(--font-body);border:none;transition:transform .18s,filter .18s;}
.fpd-acct .hbanner .hbtn:hover{transform:translateY(-1px);}
.fpd-acct .hbanner .hbtn.primary{background:linear-gradient(180deg,#7E6BD8,${ACCENT});color:#fff;box-shadow:0 14px 30px -12px rgba(91,110,225,0.75),inset 0 1px 0 rgba(255,255,255,0.18);}
.fpd-acct .hbanner .hbtn.ghost{background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.16);color:#fff;}
.fpd-acct .hbanner .hbtn.ghost:hover{background:rgba(255,255,255,0.1);}
@media (max-width:640px){.fpd-acct .hbanner{min-height:auto;} .fpd-acct .hbanner .hcontent{padding:24px 22px;max-width:none;} .fpd-acct .hbanner h1{font-size:29px;}}

.fpd-acct .card{background:#101728;border:1px solid rgba(255,255,255,0.06);border-radius:22px;}
.fpd-acct .card.pad{padding:28px;}
.fpd-acct .sec-title{font-size:19px;font-weight:600;color:${TEXT};font-family:var(--font-display);letter-spacing:-0.01em;margin-bottom:16px;}
.fpd-acct .eyebrow{font-size:12.5px;font-weight:600;color:${MUTED};display:flex;align-items:center;gap:7px;}

/* header */
.fpd-acct .pg-head{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap;}
.fpd-acct .pg-h1{font-size:30px;color:${TEXT};font-weight:600;margin:9px 0 5px;letter-spacing:-0.02em;font-family:var(--font-display);}
.fpd-acct .pg-sub{color:${MUTED};font-size:16px;max-width:640px;line-height:1.6;}
.fpd-acct .btn-primary{display:inline-flex;align-items:center;gap:8px;padding:10px 17px;border-radius:99px;background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;font-size:15.5px;font-weight:600;box-shadow:0 8px 20px -8px rgba(91,110,225,0.7),inset 0 1px 0 rgba(255,255,255,0.035);transition:filter .18s,transform .18s;border:none;cursor:pointer;font-family:var(--font-body);flex-shrink:0;}
.fpd-acct .btn-primary:hover{filter:brightness(1.08);transform:translateY(-1px);}
.fpd-acct .btn-primary:disabled{opacity:.65;cursor:default;transform:none;}
.fpd-acct .btn-ghost{display:inline-flex;align-items:center;gap:7px;padding:9px 15px;border-radius:99px;background:rgba(91,110,225,0.10);border:1px solid rgba(91,110,225,0.28);color:#6FAE8B;font-size:15.5px;font-weight:600;cursor:pointer;font-family:var(--font-body);transition:background .18s;}
.fpd-acct .btn-ghost:hover{background:rgba(91,110,225,0.18);}
.fpd-acct .btn-ghost:disabled{opacity:.6;cursor:default;}
.fpd-acct .btn-sec{display:inline-flex;align-items:center;gap:7px;padding:9px 15px;border-radius:99px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);color:${MUTED};font-size:15.5px;font-weight:600;cursor:pointer;font-family:var(--font-body);}

/* segmented tabs */
.fpd-acct .seg{display:flex;gap:3px;padding:3px;border-radius:16px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);width:fit-content;flex-wrap:wrap;}
.fpd-acct .seg button{display:inline-flex;align-items:center;gap:7px;padding:9px 16px;border-radius:99px;font-size:15.5px;font-weight:600;color:${MUTED};background:none;border:none;cursor:pointer;font-family:var(--font-body);transition:color .18s,background .18s;}
.fpd-acct .seg button.on{background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;box-shadow:0 6px 16px -8px rgba(91,110,225,0.8);}

/* KPI ledger */
.fpd-acct .kpi-stack{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;}
.fpd-acct .kpi-mini{display:flex;align-items:flex-start;gap:14px;padding:20px 18px;border-radius:18px;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.06);transition:background .15s,border-color .15s,transform .15s;}
.fpd-acct .kpi-mini:hover{background:#101728;border-color:rgba(255,255,255,0.13);transform:translateY(-1px);}
.fpd-acct .kpi-mini-ico{width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;flex-shrink:0;box-shadow:inset 0 1px 0 rgba(255,255,255,0.08);}
.fpd-acct .kpi-mini-txt{flex:1;min-width:0;}
.fpd-acct .kpi-mini-val{font-family:var(--font-display);font-size:27.5px;font-weight:700;color:${TEXT};line-height:1.15;letter-spacing:-0.01em;font-variant-numeric:tabular-nums;}
.fpd-acct .kpi-mini-lbl{font-size:14.5px;color:${MUTED};margin-top:4px;}
.fpd-acct .kpi-mini-sub{font-size:14px;color:${MUTED};margin-top:5px;display:flex;align-items:center;gap:6px;}
.fpd-acct .kpi-mini-sub .dt{width:5px;height:5px;border-radius:50%;flex-shrink:0;}
@media (max-width:640px){.fpd-acct .kpi-stack{grid-template-columns:1fr 1fr;}}
@media (max-width:430px){.fpd-acct .kpi-stack{grid-template-columns:1fr;}}

/* fields */
.fpd-acct .field label{display:block;margin-bottom:6px;font-size:12px;font-weight:600;color:${MUTED};}
.fpd-acct .field input,.fpd-acct .field select,.fpd-acct .field textarea{width:100%;padding:11px 13px;border-radius:18px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);color:${TEXT};font-size:16px;outline:none;font-family:var(--font-body);transition:border-color .18s,box-shadow .18s;}
.fpd-acct .field input::placeholder,.fpd-acct .field textarea::placeholder{color:${FAINT};}
.fpd-acct .field input:focus,.fpd-acct .field select:focus,.fpd-acct .field textarea:focus{border-color:rgba(91,110,225,0.5);box-shadow:0 0 0 3px rgba(91,110,225,0.12);}
.fpd-acct .icon-field{position:relative;}
.fpd-acct .icon-field .ic{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:${MUTED};display:flex;pointer-events:none;}
.fpd-acct .icon-field input{padding-left:40px;}
.fpd-acct .pw-toggle{position:absolute;right:13px;top:50%;transform:translateY(-50%);background:none;border:none;color:${MUTED};cursor:pointer;display:flex;}
.fpd-acct .pwbar-track{height:6px;border-radius:99px;background:#0F1624;overflow:hidden;}
.fpd-acct .pwbar-fill{height:100%;border-radius:99px;transition:width .2s;}

/* avatar */
.fpd-acct .avatar-row{display:flex;align-items:center;gap:22px;flex-wrap:wrap;}
.fpd-acct .avatar-circle{width:88px;height:88px;border-radius:50%;overflow:hidden;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:rgba(91,110,225,0.10);border:3px solid rgba(91,110,225,0.24);position:relative;}
.fpd-acct .avatar-circle img{width:100%;height:100%;object-fit:cover;}
.fpd-acct .avatar-init{font-family:var(--font-display);font-size:40.5px;font-weight:700;color:#6FAE8B;}
.fpd-acct .avatar-cam{position:absolute;bottom:0;right:0;width:28px;height:28px;border-radius:50%;background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;border:2px solid #0A0F1A;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 4px 12px -2px rgba(91,110,225,0.65);}
.fpd-acct .avatar-name{color:${TEXT};font-size:19px;font-weight:600;}
.fpd-acct .avatar-email{color:${MUTED};font-size:15px;margin-top:2px;}

/* banners */
.fpd-acct .banner{display:flex;align-items:flex-start;gap:14px;padding:16px 18px;border-radius:16px;}
.fpd-acct .banner.pos{background:rgba(95,190,145,0.06);border:1px solid rgba(95,190,145,0.26);}
.fpd-acct .banner.warn{background:rgba(217,165,94,0.06);border:1px solid rgba(217,165,94,0.26);}
.fpd-acct .banner .bicon{width:48px;height:48px;border-radius:16px;display:flex;align-items:center;justify-content:center;flex-shrink:0;}
.fpd-acct .banner .btitle{font-size:17.5px;font-weight:700;margin-bottom:3px;}
.fpd-acct .banner .btext{color:${MUTED};font-size:15.5px;line-height:1.7;margin:0;}

/* 2FA method cards */
.fpd-acct .mgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;}
.fpd-acct .mcard{padding:18px;border-radius:18px;position:relative;display:flex;flex-direction:column;background:#0F1624;border:2px solid rgba(255,255,255,0.08);transition:border-color .18s;}
.fpd-acct .mcard.active{background:rgba(91,110,225,0.05);}
.fpd-acct .mcard .mtag-active{position:absolute;top:-11px;left:16px;padding:2px 9px;border-radius:99px;font-family:var(--font-mono);font-size:12px;font-weight:700;color:#fff;}
.fpd-acct .mcard .micon{margin-bottom:10px;}
.fpd-acct .mcard .mlabel{color:${TEXT};font-size:16px;font-weight:700;margin-bottom:4px;}
.fpd-acct .mcard .mdesc{color:${MUTED};font-size:15px;line-height:1.6;flex:1;}
.fpd-acct .mcard .mtagline{font-family:var(--font-mono);font-size:12.5px;font-weight:700;margin-top:8px;}
.fpd-acct .mcard .mbtn{margin-top:12px;padding:9px;border-radius:18px;font-size:15px;font-weight:700;border:none;cursor:pointer;font-family:var(--font-body);transition:filter .18s;}
.fpd-acct .mcard .mbtn:hover{filter:brightness(1.1);}
@media (max-width:900px){.fpd-acct .mgrid{grid-template-columns:1fr;}}

.fpd-acct .active-note{display:flex;align-items:center;gap:9px;padding:11px 15px;border-radius:16px;background:rgba(95,190,145,0.07);border:1px solid rgba(95,190,145,0.22);color:#D99A6B;font-size:15px;}
.fpd-acct .active-note strong{font-weight:700;}

/* steps (encryption how-it-works) */
.fpd-acct .steps{display:flex;flex-direction:column;gap:10px;}
.fpd-acct .step{display:flex;align-items:flex-start;gap:14px;padding:14px 16px;border-radius:16px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);}
.fpd-acct .step .snum{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-family:var(--font-mono);font-size:15px;font-weight:700;flex-shrink:0;}
.fpd-acct .step .stitle{color:${TEXT};font-size:16px;font-weight:600;margin-bottom:4px;}
.fpd-acct .step .sdesc{color:${MUTED};font-size:15px;line-height:1.7;}

/* encryption stat trio */
.fpd-acct .stat3{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;}
.fpd-acct .stat3 .scell{padding:16px;text-align:center;}
.fpd-acct .stat3 .sval{font-family:var(--font-display);font-size:19px;font-weight:700;}
.fpd-acct .stat3 .slbl{color:${TEXT};font-size:14px;font-weight:500;margin-top:4px;}
.fpd-acct .stat3 .ssub{color:${MUTED};font-size:12.5px;margin-top:2px;}
@media (max-width:900px){.fpd-acct .stat3{grid-template-columns:1fr;}}

/* encrypted file chips */
.fpd-acct .filetag{display:inline-flex;align-items:center;gap:7px;padding:7px 11px;border-radius:18px;background:rgba(95,190,145,0.07);border:1px solid rgba(95,190,145,0.22);color:${TEXT};font-size:15px;}
.fpd-acct .filetag .fbadge{padding:2px 6px;border-radius:5px;font-family:var(--font-mono);font-size:12px;font-weight:700;background:rgba(95,190,145,0.16);color:#D99A6B;}

/* notification rows */
.fpd-acct .nrow{display:flex;align-items:center;justify-content:space-between;padding:14px 0;border-bottom:1px solid rgba(255,255,255,0.08);gap:16px;}
.fpd-acct .nrow:last-of-type{border-bottom:none;}
.fpd-acct .nlabel{color:${TEXT};font-size:16px;font-weight:500;}
.fpd-acct .nsub{color:${MUTED};font-size:14.5px;margin-top:2px;}

/* toggle switch */
.fpd-acct .toggle{position:relative;width:44px;height:24px;border-radius:99px;flex-shrink:0;border:1px solid;cursor:pointer;transition:background .18s,border-color .18s;padding:0;}
.fpd-acct .toggle .thumb{position:absolute;top:3px;width:16px;height:16px;border-radius:50%;background:#0A0F1A;transition:left .18s;}

/* modal */
.fpd-acct .backdrop{position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(5,8,14,0.75);backdrop-filter:blur(8px);}
.fpd-acct .modal{width:100%;max-width:400px;}
.fpd-acct .modal-head{display:flex;align-items:center;justify-content:space-between;padding:18px 22px;border-bottom:1px solid rgba(255,255,255,0.08);}
.fpd-acct .modal-head h3{font-family:var(--font-display);font-size:20px;color:${TEXT};font-weight:600;}
.fpd-acct .modal-head button{background:none;border:none;color:${MUTED};cursor:pointer;display:flex;}
.fpd-acct .modal-body{padding:22px;display:flex;flex-direction:column;gap:14px;}
.fpd-acct .modal-body p{margin:0;}
.fpd-acct .code-input{width:100%;padding:11px 13px;border-radius:18px;background:#0F1624;border:1px solid rgba(255,255,255,0.08);color:${TEXT};outline:none;font-family:var(--font-mono);text-align:center;font-size:30px;letter-spacing:0.3em;transition:border-color .18s,box-shadow .18s;}
.fpd-acct .code-input:focus{border-color:rgba(91,110,225,0.5);box-shadow:0 0 0 3px rgba(91,110,225,0.12);}
.fpd-acct .demo-note{color:${MUTED};font-size:14px;text-align:center;margin-top:8px;}
.fpd-acct .modal-foot{display:flex;align-items:center;gap:10px;padding:16px 22px;border-top:1px solid rgba(255,255,255,0.08);}
.fpd-acct .modal-foot .save{flex:1;padding:12px;border-radius:18px;font-size:16px;font-weight:700;border:none;cursor:pointer;background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;font-family:var(--font-body);transition:filter .18s;}
.fpd-acct .modal-foot .save:hover{filter:brightness(1.08);}
.fpd-acct .modal-foot .save:disabled{opacity:.7;cursor:default;}
`;

/* ── Turning email OTP off ──────────────────────────────────────────
   Switching 2FA off has to be at least as hard as getting past it, or a
   stolen password plus an unchallenged session is enough to remove it. The
   native methods are covered by requiring an aal2 session server-side; email
   OTP has no aal2 to require, so it asks for a fresh code instead. */
function DisableEmailOtpModal({ contact, onDisabled, onClose }: {
  contact: string; onDisabled: () => void; onClose: () => void;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(true);

  useEffect(() => {
    startEmailCode()
      .catch(err => toast.error(err instanceof Error ? err.message : "Could not send a code"))
      .finally(() => setSending(false));
  }, []);

  async function confirm() {
    if (code.length < 6) { toast.error("Please enter the 6-digit code"); return; }
    setBusy(true);
    try {
      await disableTwoFactor(code);
      onDisabled();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not turn two-factor off");
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="backdrop">
      <div className="card modal">
        <div className="modal-head">
          <h3>Turn off two-factor</h3>
          <button onClick={onClose}><X size={16}/></button>
        </div>
        <div className="modal-body">
          <p style={{ color: MUTED, fontSize: 16, lineHeight: 1.7 }}>
            {sending
              ? `Sending a confirmation code to ${contact}…`
              : `Enter the 6-digit code we sent to ${contact} to confirm it's you.`}
          </p>
          <div className="field">
            <label>VERIFICATION CODE</label>
            <input
              value={code} onChange={e => setCode(e.target.value.replace(/\D/g,"").slice(0,6))}
              placeholder="000000" maxLength={6}
              inputMode="numeric" autoComplete="one-time-code"
              className="code-input"
              autoFocus/>
          </div>
        </div>
        <div className="modal-foot">
          <button className="save" onClick={confirm} disabled={busy || code.length < 6}>
            {busy ? "Turning off…" : "Turn off two-factor"}
          </button>
          <button className="btn-sec" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/* ── Main component ─────────────────────────────────────────────── */
export function AccountSettings() {
  const { user, updateUser, docs } = useDemo();
  const { authUser } = useAuth();
  const photoRef = useRef<HTMLInputElement>(null);
  const personalRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  // ?tab=security opens straight on two-factor sign-in (the Getting started guide links there).
  const [tab, setTab] = useState<SettingsTab>(() =>
    new URLSearchParams(window.location.search).get("tab") === "security" ? "security" : "profile");
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  // Profile state
  const [name, setName]     = useState(user.name);
  const [email, setEmail]   = useState(user.email);
  const [phone, setPhone]   = useState(user.phone);
  const [saving, setSaving] = useState(false);

  // Demographics — feed the admin Analytics tab; optional and editable here
  // so accounts created before this field existed can still fill it in.
  const [gender, setGender] = useState(user.gender);
  const [birthdate, setBirthdate] = useState(user.birthdate);
  const [country, setCountry] = useState(user.country);
  const [referralSource, setReferralSource] = useState(user.referralSource);
  const [usState, setUsState] = useState(user.state);
  const [city, setCity] = useState(user.city);
  const [relationship, setRelationship] = useState(user.relationshipStatus);

  /* The account row usually loads after this screen mounts (always on a
     hard refresh), and useState only reads its first value, so the form
     used to stay blank. Re-sync whenever the saved profile changes. */
  useEffect(() => {
    setName(user.name); setEmail(user.email); setPhone(user.phone);
    setGender(user.gender); setBirthdate(user.birthdate);
    setCountry(user.country); setReferralSource(user.referralSource);
    setUsState(user.state); setCity(user.city); setRelationship(user.relationshipStatus);
  }, [user.name, user.email, user.phone, user.gender, user.birthdate, user.country, user.referralSource, user.state, user.city, user.relationshipStatus]);

  /* The hero's Edit Profile button: the Profile tab is usually already
     open, so switching to it alone looked like nothing happened. */
  function goEditProfile() {
    setTab("profile");
    requestAnimationFrame(() => {
      personalRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      nameInputRef.current?.focus({ preventScroll: true });
    });
  }

  // Security / 2FA state — loaded from the server, never assumed. Until the
  // first fetch lands twoFA is null, which the UI renders as "checking" rather
  // than as "off" (claiming an account is unprotected when it is would be worse
  // than a spinner).
  const [twoFA, setTwoFA]                     = useState<TwoFactorState | null>(null);
  const [enrollMethod, setEnrollMethod]        = useState<TwoFAMethod | null>(null);
  const [showDisableOtp, setShowDisableOtp]    = useState(false);
  const [twoFABusy, setTwoFABusy]              = useState(false);
  const [showCurrentPw, setShowCurrentPw]     = useState(false);
  const [showNewPw, setShowNewPw]             = useState(false);
  const [currentPw, setCurrentPw]             = useState("");
  const [newPw, setNewPw]                     = useState("");
  const [confirmPw, setConfirmPw]             = useState("");
  const [changingPw, setChangingPw]           = useState(false);

  // Notification state
  const [notifEmail, setNotifEmail]           = useState(true);
  const [notifSMS, setNotifSMS]               = useState(false);
  const [notifPush, setNotifPush]             = useState(false);
  const [pushBusy, setPushBusy]               = useState(false);
  const [notifStorageAlerts, setNotifStorage] = useState(true);
  const [notifContactUpdates, setNotifContact]= useState(true);
  const [notifMarketing, setNotifMarketing]   = useState(false);

  // The other toggles are saved in notification_preferences (migration
  // 050); they used to be screen-only and reset on every visit.
  const [prefsBusy, setPrefsBusy] = useState(false);
  useEffect(() => {
    if (!authUser) return;
    supabase.from("notification_preferences").select("*").eq("user_id", authUser.id).maybeSingle()
      .then(({ data, error }) => {
        // Otherwise the switches show their defaults as if they were saved.
        if (error) { toast.error("Couldn't load your notification settings. Refresh to try again."); return; }
        if (!data) return;
        setNotifEmail(data.email); setNotifSMS(data.sms); setNotifStorage(data.storage_alerts);
        setNotifContact(data.contact_updates); setNotifMarketing(data.marketing);
      });
  }, [authUser]);
  const savePrefs = async () => {
    if (!authUser) return;
    setPrefsBusy(true);
    const { error } = await supabase.from("notification_preferences").upsert({
      user_id: authUser.id, email: notifEmail, sms: false, storage_alerts: notifStorageAlerts,
      contact_updates: notifContactUpdates, marketing: notifMarketing, updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    setPrefsBusy(false);
    if (error) toast.error(`Couldn't save: ${error.message}`);
    else toast.success("Notification preferences saved");
  };

  // Push Notifications reflects a real browser subscription, not a saved
  // preference — initialize it from what's actually registered.
  useEffect(() => {
    hasActivePushSubscription().then(setNotifPush).catch(() => {});
  }, []);

  // 2FA lives on the server (account_2fa_settings is read-only to the browser,
  // and the native factors live in Supabase Auth), so this screen reflects it
  // rather than holding its own copy.
  useEffect(() => {
    let cancelled = false;
    getTwoFactorState()
      .then(state => { if (!cancelled) setTwoFA(state); })
      .catch(() => { /* the Security tab shows an unavailable state */ });
    return () => { cancelled = true; };
  }, []);

  async function togglePush() {
    if (!authUser?.id || pushBusy) return;
    setPushBusy(true);
    try {
      if (notifPush) {
        await unsubscribeFromPush(authUser.id);
        setNotifPush(false);
        toast.success("Push Notifications disabled");
        return;
      }
      if (!isPushSupported()) {
        toast.error("Push notifications need the installed app — add Final Pass Down to your home screen or desktop first.");
        return;
      }
      const ok = await subscribeToPush(authUser.id);
      if (ok) {
        setNotifPush(true);
        toast.success("Push Notifications enabled");
      } else if (typeof Notification !== "undefined" && Notification.permission === "denied") {
        toast.error("Push notifications are blocked for this site in your browser settings.");
      } else {
        toast.error("Couldn't enable push notifications on this device. Try again after installing the app.");
      }
    } finally {
      setPushBusy(false);
    }
  }

  /* The photo used to live only in this screen's state and vanished on
     refresh. It now goes to the private record-photos bucket, and its path
     is saved to users.avatar_url, which also shows it in the sidebar. */
  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !authUser) return;
    setPhotoBusy(true);
    try {
      const img = await prepareImage(file);
      URL.revokeObjectURL(img.url);
      const path = await db.uploadRecordPhoto(authUser.id, img.blob);
      await updateUser({ photoUrl: path });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not upload the photo");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function saveProfile() {
    const newEmail = email.trim();
    if (!name.trim() || !newEmail) { toast.error("Name and email are required"); return; }
    // Optional here (older accounts may have none), but never under 18.
    const ageProblem = birthdate && birthdate !== user.birthdate ? birthdateProblem(birthdate) : null;
    if (ageProblem) { toast.error(ageProblem); return; }
    setSaving(true);
    await updateUser({
      name: name.trim(), phone: phone.trim(),
      gender, birthdate, country, referralSource,
      state: usState, city, relationshipStatus: relationship,
    });
    if (newEmail.toLowerCase() !== user.email.toLowerCase()) {
      const { error } = await requestEmailChange(newEmail);
      if (error) {
        toast.error(`Email not changed: ${error.message}`);
        setEmail(user.email);
      } else {
        setPendingEmail(newEmail);
        toast.success(`Confirmation sent to ${newEmail}. Your sign-in email changes once you click the link.`, { duration: 9000 });
      }
    }
    setSaving(false);
  }

  async function refresh2FA() {
    try {
      setTwoFA(await getTwoFactorState());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load your security settings");
    }
  }

  async function disable2FA() {
    if (!twoFA?.method || twoFABusy) return;

    // Email OTP needs a fresh code; the native methods are gated server-side on
    // the session already having satisfied the factor this sign-in.
    if (twoFA.method === "email_otp") { setShowDisableOtp(true); return; }

    setTwoFABusy(true);
    try {
      await disableTwoFactor();
      await refresh2FA();
      toast.success("Two-factor authentication turned off");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not turn two-factor off");
    } finally {
      setTwoFABusy(false);
    }
  }

  async function newBackupCodes() {
    if (twoFABusy) return;
    setTwoFABusy(true);
    try {
      const { backupCodes } = await regenerateBackupCodes();
      await refresh2FA();
      // Shown once, same as at enrollment — put them somewhere the user can act on.
      const body =
        "Final Pass Down — two-step verification backup codes\n" +
        `Generated ${new Date().toLocaleString()}\n\n` + backupCodes.join("\n") + "\n";
      const url = URL.createObjectURL(new Blob([body], { type: "text/plain" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "final-pass-down-backup-codes.txt";
      a.click();
      URL.revokeObjectURL(url);
      toast.success("New backup codes downloaded — the old ones no longer work");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not generate new codes");
    } finally {
      setTwoFABusy(false);
    }
  }

  function changePassword() {
    if (!currentPw) { toast.error("Enter your current password"); return; }
    if (newPw.length < 8) { toast.error("New password must be at least 8 characters"); return; }
    if (newPw !== confirmPw) { toast.error("New passwords don't match"); return; }
    if (newPw === currentPw) { toast.error("Choose a password different from the current one"); return; }
    setChangingPw(true);
    changePasswordOnServer(currentPw, newPw)
      .then(() => {
        setCurrentPw(""); setNewPw(""); setConfirmPw("");
        toast.success("Password updated. Use the new one next time you sign in.");
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "Couldn't change the password"))
      .finally(() => setChangingPw(false));
  }

  const TABS: { id: SettingsTab; label: string }[] = [
    { id:"profile",       label:"Profile" },
    { id:"security",      label:"Security & 2FA" },
    { id:"encryption",    label:"Encryption" },
    { id:"notifications", label:"Notifications" },
  ];

  const twoFAEnabled = twoFA?.enabled ?? false;
  const twoFAMethod = twoFA?.method ?? null;
  const METHOD_LABELS: Record<TwoFAMethod, string> = {
    sms: "SMS", email_otp: "Email OTP", authenticator: "Authenticator App",
  };
  const methodLabel = twoFAMethod ? METHOD_LABELS[twoFAMethod] : null;

  // ── KPI ledger (pure display, derived from existing state) ──
  const profileFieldsFilled = [name, email, phone].filter(v => v.trim().length > 0).length;
  const notifEnabledCount = [notifEmail, notifSMS, notifPush, notifStorageAlerts, notifContactUpdates, notifMarketing].filter(Boolean).length;
  const kpis = [
    { label:"Profile", value:`${profileFieldsFilled}/3`, sub:"Fields complete", icon:<User size={14}/>, dot: profileFieldsFilled === 3 ? POS : ACCENT2 },
    { label:"Two-Factor Auth",
      value: twoFA === null ? "…" : twoFAEnabled ? "Active" : "Off",
      sub: twoFA === null ? "Checking" : twoFAEnabled ? `Via ${methodLabel}` : "Not enabled",
      icon:<Shield size={14}/>,
      dot: twoFA === null ? ACCENT2 : twoFAEnabled ? POS : WARN },
    { label:"Encryption", value:"AES-256", sub:"At rest, always on", icon:<Lock size={14}/>, dot:POS },
    { label:"Notifications", value:`${notifEnabledCount}/6`, sub:"Channels enabled", icon:<Bell size={14}/>, dot:ACCENT2 },
  ];

  return (
    <div className="fpd-acct">
      <style dangerouslySetInnerHTML={{ __html: ACCT_CSS }} />
      <div className="fpd-acct-grain" />

      <div className="wrap">
        {/* ── Hero banner ── */}
        <div className="hbanner">
          <div className="art" style={{ backgroundImage: `linear-gradient(160deg, rgba(91,110,225,0.38), rgba(91,167,214,0.2)), url(${heroAccountPhoto})` }} />
          <div className="scrim" />
          <div className="hcontent">
            <span className="heyebrow">Account &amp; Security</span>
            <h1>Your identity, <span className="accent">fully in your control.</span></h1>
            <p>Profile details, two-factor authentication, encryption, and notification preferences — all in one place.</p>
            <div className="hactions">
              <button className="hbtn primary" onClick={goEditProfile}><User size={15} /> Edit Profile</button>
              <button className="hbtn ghost" onClick={() => setTab("security")}><Shield size={15} /> Security &amp; 2FA</button>
            </div>
          </div>
        </div>

        {/* ── Header ── */}
        <div className="pg-head">
          <div style={{ minWidth: 0 }}>
            <div className="eyebrow"><Shield size={12} /> Account &amp; Security</div>
            <h1 className="pg-h1">Account Settings</h1>
            <div className="pg-sub">Manage your profile, security, encryption, and notification preferences.</div>
          </div>
        </div>

        {/* ── KPI ledger ── */}
        <div className="kpi-stack" data-i18n="two-step">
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

        {/* ── Tab bar ── */}
        <div className="seg">
          {TABS.map(t => (
            <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
              {TAB_ICONS[t.id]}
              {t.label}
            </button>
          ))}
        </div>

        {/* ── Profile tab ── */}
        {tab === "profile" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Avatar */}
            <div className="card pad">
              <h3 className="sec-title">Profile Photo</h3>
              <div className="avatar-row">
                <div className="avatar-circle">
                  {user.photoUrl
                    ? <StoredImage src={user.photoUrl} alt="Profile" />
                    : <span className="avatar-init">{user.avatar}</span>
                  }
                  <button className="avatar-cam" disabled={photoBusy} onClick={() => photoRef.current?.click()}>
                    <Camera size={13}/>
                  </button>
                  <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload}/>
                </div>
                <div>
                  <div translate="no" className="avatar-name">{user.name}</div>
                  <div className="avatar-email">{user.email}</div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                    <button onClick={() => photoRef.current?.click()} disabled={photoBusy} className="btn-ghost">
                      <Camera size={12}/> {photoBusy ? "Uploading…" : user.photoUrl ? "Change Photo" : "Add Photo"}
                    </button>
                    {user.photoUrl && !photoBusy && (
                      <button onClick={() => updateUser({ photoUrl: "" })} className="btn-ghost">
                        <X size={12}/> Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Profile fields */}
            <div ref={personalRef} className="card pad" style={{ display: "flex", flexDirection: "column", gap: 14, scrollMarginTop: 16 }}>
              <h3 className="sec-title">Personal Information</h3>
              {[
                { label:"FULL NAME",     value:name,  set:setName,  ph:"Your full name",     icon:<User size={14}/>,  type:"text", ref:nameInputRef },
                { label:"EMAIL ADDRESS", value:email, set:setEmail, ph:"your@email.com",      icon:<Mail size={14}/>,  type:"email" },
                { label:"PHONE NUMBER",  value:phone, set:setPhone, ph:"+1 (555) 000-0000",   icon:<Phone size={14}/>, type:"tel" },
              ].map(f => (
                <div key={f.label} className="field">
                  <label>{f.label}</label>
                  <div className="icon-field">
                    <span className="ic">{f.icon}</span>
                    <input ref={"ref" in f ? f.ref : undefined} type={f.type} value={f.value} onChange={e => f.set(e.target.value)} placeholder={f.ph} />
                  </div>
                  {f.type === "email" && (
                    <div style={{ fontSize: 13.5, color: pendingEmail ? "#D9A55E" : "#929CBC", marginTop: 6, lineHeight: 1.5 }}>
                      {pendingEmail
                        ? `Waiting for you to confirm ${pendingEmail}. Check that inbox (and your current one) for the link.`
                        : "This is your sign-in email. Changing it sends a confirmation link to the new address."}
                    </div>
                  )}
                </div>
              ))}
              <button onClick={saveProfile} disabled={saving} className="btn-primary" style={{ width: "fit-content" }}>
                <Save size={14}/>{saving ? "Saving…" : "Save Changes"}
              </button>
            </div>

            {/* Demographics — optional, feeds aggregate admin analytics only */}
            <div className="card pad" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <h3 className="sec-title">About You <span style={{ color:"#4A5A7A", fontWeight:400, fontSize:13 }}>(optional)</span></h3>
              <div className="grid grid-cols-2 gap-3" style={{ display:"grid" }}>
                <div className="field">
                  <label>GENDER</label>
                  <select value={gender} onChange={e => setGender(e.target.value)}>
                    <option value="">Prefer not to say</option>
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="nonbinary">Non-binary</option>
                  </select>
                </div>
                <div className="field">
                  <label>DATE OF BIRTH</label>
                  <input type="date" value={birthdate} onChange={e => setBirthdate(e.target.value)} max={new Date().toISOString().slice(0,10)}/>
                </div>
                <div className="field">
                  <label>COUNTRY</label>
                  <select data-i18n="address" value={country} onChange={e => {
                    setCountry(e.target.value);
                    // A region typed for another country isn't in the US list: the
                    // dropdown would look empty while still saving it.
                    if (e.target.value === "United States" && !US_STATES.includes(usState)) setUsState("");
                  }}>
                    <option value="">Select...</option>
                    {["United States","Canada","United Kingdom","Australia","Ireland","Germany","France","Spain","Mexico","India","Other"].map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>{country === "United States" ? "STATE" : "STATE / PROVINCE / REGION"}</label>
                  {country === "United States" ? (
                    <select data-i18n="address" value={usState} onChange={e => setUsState(e.target.value)}>
                      <option value="">Select...</option>
                      {US_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  ) : (
                    <input value={usState} onChange={e => setUsState(e.target.value)} maxLength={80} placeholder="e.g. Ontario"/>
                  )}
                </div>
                <div className="field">
                  <label>CITY</label>
                  <input value={city} onChange={e => setCity(e.target.value)} maxLength={120} placeholder="e.g. Austin"/>
                </div>
                <div className="field">
                  <label>RELATIONSHIP STATUS</label>
                  <select value={relationship} onChange={e => setRelationship(e.target.value)}>
                    <option value="">Select...</option>
                    {RELATIONSHIP_OPTIONS.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>HOW DID YOU HEAR ABOUT US?</label>
                  <select value={referralSource} onChange={e => setReferralSource(e.target.value)}>
                    <option value="">Select...</option>
                    {[{id:"search",label:"Search engine"},{id:"social",label:"Social media"},{id:"friend",label:"Friend or family"},{id:"advisor",label:"Financial / legal advisor"},{id:"ad",label:"Online ad"},{id:"other",label:"Other"}].map(r => (
                      <option key={r.id} value={r.id}>{r.label}</option>
                    ))}
                  </select>
                </div>
              </div>
              <button onClick={saveProfile} disabled={saving} className="btn-primary" style={{ width: "fit-content" }}>
                <Save size={14}/>{saving ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </div>
        )}

        {/* ── Security tab ── */}
        {tab === "security" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

            {/* 2FA status banner */}
            <div className={`banner ${twoFAEnabled ? "pos" : "warn"}`}>
              {twoFAEnabled
                ? <CheckCircle size={20} color="#FFFFFF" style={{ flexShrink: 0, marginTop: 1 }}/>
                : <AlertCircle size={20} color={WARN} style={{ flexShrink: 0, marginTop: 1 }}/>
              }
              <div>
                <div className="btitle" style={{ color: twoFAEnabled ? "#D99A6B" : WARN }}>
                  {twoFAEnabled ? `Two-Factor Authentication Active — ${methodLabel}` : "Two-Factor Authentication Not Enabled"}
                </div>
                <p className="btext">
                  {twoFAEnabled
                    ? "Your account is protected with an extra verification step on every login."
                    : "Add an extra layer of security to your account. Every login will require a verification code as well as your password."}
                </p>
              </div>
            </div>

            {/* 2FA method selection */}
            <div className="card pad" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <h3 className="sec-title" style={{ marginBottom: 0 }}>Two-Factor Authentication (2FA)</h3>

              <div className="mgrid">
                {[
                  {
                    id:"sms" as TwoFAMethod,
                    icon:<Smartphone size={22}/>,
                    color:"#D99A6B",
                    label:"SMS Text Message",
                    desc:"A 6-digit code is sent to your mobile phone number via text message on each login.",
                    tag:"Most convenient",
                  },
                  {
                    id:"email_otp" as TwoFAMethod,
                    icon:<Mail size={22}/>,
                    color:"#6E90C9",
                    label:"Email OTP",
                    desc:"A one-time password is sent to your registered email address on each login. Only as strong as your email account itself.",
                    tag:"Simplest to set up",
                  },
                  {
                    id:"authenticator" as TwoFAMethod,
                    icon:<Key size={22}/>,
                    color:"#6FAE8B",
                    label:"Authenticator App",
                    desc:"Use Google Authenticator or Authy to generate time-based codes without internet.",
                    tag:"Most secure — recommended",
                  },
                ].map(m => {
                  const isActive = twoFAEnabled && twoFAMethod === m.id;
                  // One method at a time: another card's "Enable" would have to
                  // tear this one down first, so say so instead of failing later.
                  const blocked = twoFAEnabled && !isActive;
                  const pending = twoFA === null;
                  const disabled = pending || blocked || twoFABusy;
                  return (
                    <div key={m.id} className={`mcard${isActive ? " active" : ""}`}
                      style={{ borderColor: isActive ? m.color : undefined }}>
                      {isActive && (
                        <div className="mtag-active" style={{ background: m.color }}>ACTIVE</div>
                      )}
                      <div className="micon" style={{ color: m.color }}>{m.icon}</div>
                      <div className="mlabel">{m.label}</div>
                      <div className="mdesc">{m.desc}</div>
                      <div className="mtagline" style={{ color: m.color }}>{m.tag}</div>
                      <button
                        onClick={() => isActive ? disable2FA() : setEnrollMethod(m.id)}
                        disabled={disabled}
                        className="mbtn"
                        style={{ background:isActive?`${m.color}18`:m.color,
                          color:isActive?m.color:"#fff",
                          border:isActive?`1px solid ${m.color}40`:"none",
                          opacity: disabled && !isActive ? 0.45 : 1,
                          cursor: disabled ? "default" : "pointer" }}>
                        {pending ? "Checking…" : isActive ? (twoFABusy ? "Working…" : "Disable") : blocked ? "Switch off current method first" : "Enable"}
                      </button>
                    </div>
                  );
                })}
              </div>

              {twoFAEnabled && twoFA && (
                <>
                  <div className="active-note">
                    <Shield size={13} color="#FFFFFF"/>
                    <span>
                      2FA is active via{" "}
                      <strong>
                        {twoFA.method === "sms" ? `SMS to ${twoFA.phone ?? "your phone"}`
                          : twoFA.method === "email_otp" ? `email to ${authUser?.email ?? email}`
                          : "your authenticator app"}
                      </strong>. Every login requires a verification code.
                    </span>
                  </div>

                  <div className="nrow" style={{ borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: 16 }}>
                    <div>
                      <div className="nlabel">Backup codes</div>
                      <div className="nsub">
                        {twoFA.backupCodesRemaining > 0
                          ? `${twoFA.backupCodesRemaining} unused ${twoFA.backupCodesRemaining === 1 ? "code" : "codes"} left — your way back in if you lose your device.`
                          : "No codes left. Generate a new set before you need them."}
                      </div>
                    </div>
                    <button className="btn-sec" onClick={newBackupCodes} disabled={twoFABusy}
                      style={{ flexShrink: 0 }}>
                      {twoFABusy ? "Working…" : "Generate new codes"}
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Identity verification (Didit) — voluntary; Emergency Recovery asks for it */}
            {/* The ID check comes with a plan (or a contact invitation). */}
            {user.plan !== "none" && <IdentityStatusCard/>}

            {/* Change password */}
            <div className="card pad" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <h3 className="sec-title" style={{ marginBottom: 0 }}>Change Password</h3>
              {[
                { label:"CURRENT PASSWORD", value:currentPw, set:setCurrentPw, show:showCurrentPw, toggle:() => setShowCurrentPw(!showCurrentPw) },
                { label:"NEW PASSWORD",     value:newPw,     set:setNewPw,     show:showNewPw,     toggle:() => setShowNewPw(!showNewPw) },
                { label:"CONFIRM NEW PASSWORD", value:confirmPw, set:setConfirmPw, show:showNewPw, toggle:() => setShowNewPw(!showNewPw) },
              ].map(f => (
                <div key={f.label} className="field">
                  <label>{f.label}</label>
                  <div style={{ position: "relative" }}>
                    <input type={f.show?"text":"password"} value={f.value} onChange={e => f.set(e.target.value)}
                      placeholder="••••••••••" style={{ paddingRight: 44 }}/>
                    <button type="button" onClick={f.toggle} className="pw-toggle">
                      {f.show ? <EyeOff size={16}/> : <Eye size={16}/>}
                    </button>
                  </div>
                </div>
              ))}
              {newPw && (
                <div className="pwbar-track">
                  <div className="pwbar-fill"
                    style={{ width:`${Math.min(newPw.length * 8, 100)}%`,
                      background: newPw.length < 8 ? NEG : newPw.length < 12 ? WARN : POS }}/>
                </div>
              )}
              <button onClick={changePassword} disabled={changingPw} className="btn-ghost" style={{ width: "fit-content" }}>
                <Lock size={14}/>{changingPw ? "Updating…" : "Update Password"}
              </button>
            </div>
          </div>
        )}

        {/* ── Encryption tab ── */}
        {tab === "encryption" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Active encryption banner */}
            <div className="banner pos" style={{ border: "2px solid rgba(95,190,145,0.3)" }}>
              <div className="bicon" style={{ background: "rgba(95,190,145,0.12)" }}>
                <Lock size={22} color="#FFFFFF"/>
              </div>
              <div>
                <div className="btitle" style={{ color: "#D99A6B" }}>
                  Encryption Active — Always On
                </div>
                <p className="btext">
                  Every file travels to Final Pass Down over an encrypted connection (TLS) and is stored <strong style={{ color: TEXT }}>encrypted at rest with AES-256</strong>. Your saved passwords and Auto Pay logins go further: they are encrypted <strong style={{ color: TEXT }}>on your device</strong> with your vault passphrase, so no one at Final Pass Down can read them.
                </p>
              </div>
            </div>

            {/* How it works */}
            <div className="card pad">
              <h3 className="sec-title">How Your Information Is Protected</h3>
              <div className="steps">
                {[
                  {
                    step:"1", color:"#6E90C9",
                    title:"In Transit — Encrypted Connection",
                    desc:"Everything you upload or view travels over HTTPS (TLS 1.2+), so it can't be read or changed on the way between your device and our servers.",
                  },
                  {
                    step:"2", color:"#6FAE8B",
                    title:"At Rest — AES-256 Storage Encryption",
                    desc:"Documents, photos and records are stored in private, encrypted storage (AES-256). Files are never public: each download uses a short-lived signed link issued only to you or to a contact you have granted access.",
                  },
                  {
                    step:"3", color:"#D99A6B",
                    title:"Access — Only You and the People You Choose",
                    desc:"Database rules tie every record to your account. Legacy and Guardian contacts see only what you share with them, and only after their access is approved. Two-step verification protects your sign-in.",
                  },
                  {
                    step:"4", color:WARN,
                    title:"Passwords — Encrypted on Your Device",
                    desc:"Password Manager and Auto Pay credentials are encrypted in your browser with AES-256-GCM, using a key derived from your vault passphrase (PBKDF2, 600,000 iterations). The key never leaves your device, so we cannot read these entries.",
                  },
                ].map(s => (
                  <div key={s.step} className="step">
                    <div className="snum" style={{ background: `${s.color}22`, color: s.color }}>
                      {s.step}
                    </div>
                    <div>
                      <div className="stitle">{s.title}</div>
                      <div className="sdesc">{s.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Encryption stats */}
            <div className="stat3">
              {[
                { label:"Files at Rest",    value:"AES-256",     color:"#6E90C9", sub:"Private encrypted storage" },
                { label:"In Transit",       value:"TLS",         color:"#6FAE8B", sub:"HTTPS on every request" },
                { label:"Saved Passwords",  value:"On-device",   color:"#D99A6B", sub:"Only your passphrase unlocks them" },
              ].map(s => (
                <div key={s.label} className="card scell">
                  <div className="sval" style={{ color: s.color }}>{s.value}</div>
                  <div className="slbl">{s.label}</div>
                  <div className="ssub">{s.sub}</div>
                </div>
              ))}
            </div>

            {/* Encrypted badge shown on all files */}
            <div className="card pad">
              <div className="eyebrow" style={{ marginBottom: 10 }}>ENCRYPTION STATUS ON ALL YOUR FILES</div>
              {docs.length === 0 ? (
                <div style={{ color: MUTED, fontSize: 14 }}>No files uploaded yet. Everything you add to your vault is encrypted automatically.</div>
              ) : (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {docs.slice(0, 5).map(d => (
                    <div key={d.id} className="filetag">
                      <Lock size={10} color="#FFFFFF"/>
                      <span>{d.name}</span>
                      <span className="fbadge" title="Stored encrypted at rest (AES-256)">ENCRYPTED</span>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ color: MUTED, fontSize: 14, marginTop: 10 }}>
                All {docs.length} file{docs.length === 1 ? "" : "s"} in your vault are encrypted. This cannot be disabled.
              </div>
            </div>
          </div>
        )}

        {/* ── Notifications tab ── */}
        {tab === "notifications" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="card pad">
              <h3 className="sec-title">Notification Preferences</h3>
              {[
                { label:"Email Notifications",        sub:"Receive important updates to your email address",       value:notifEmail,          set:setNotifEmail },
                { label:"SMS Notifications",          sub:"Not available yet — text messages are used only for sign-in codes", value:false, set:setNotifSMS },
                { label:"Push Notifications",         sub:"In-app and device push notifications",                  value:notifPush,           set:setNotifPush },
                { label:"Storage Alerts",             sub:"Alerts when storage reaches 80%, 90%, and 95%",         value:notifStorageAlerts,  set:setNotifStorage },
                { label:"Marketing & Product Updates",sub:"Announcements and news emails from Final Pass Down",    value:notifMarketing,      set:setNotifMarketing },
              ].map(n => (
                <div key={n.label} className="nrow">
                  <div>
                    <div className="nlabel">{n.label}</div>
                    <div className="nsub">{n.sub}</div>
                  </div>
                  <button
                    onClick={() => n.label === "Push Notifications"
                      ? togglePush()
                      : n.set(!n.value)}
                    disabled={(n.label === "Push Notifications" && pushBusy) || n.label === "SMS Notifications"}
                    className="toggle"
                    style={{ background:n.value?"rgba(91,110,225,0.85)":"rgba(255,255,255,0.06)", borderColor:n.value?ACCENT:"rgba(255,255,255,0.14)",
                      opacity: (n.label === "Push Notifications" && pushBusy) || n.label === "SMS Notifications" ? 0.45 : 1 }}>
                    <div className="thumb" style={{ left:n.value?24:4 }}/>
                  </button>
                </div>
              ))}
              <button onClick={() => void savePrefs()} disabled={prefsBusy}
                className="btn-primary" style={{ marginTop: 6, width: "fit-content", opacity: prefsBusy ? 0.6 : 1 }}>
                <Save size={14}/> {prefsBusy ? "Saving…" : "Save Preferences"}
              </button>
            </div>
          </div>
        )}

        {enrollMethod && (
          <TwoFactorEnrollModal
            method={enrollMethod}
            email={authUser?.email ?? email}
            onEnrolled={() => {
              refresh2FA();
              toast.success("Two-factor authentication is on");
            }}
            onClose={() => setEnrollMethod(null)}
          />
        )}

        {showDisableOtp && (
          <DisableEmailOtpModal
            contact={authUser?.email ?? email}
            onDisabled={() => {
              setShowDisableOtp(false);
              refresh2FA();
              toast.success("Two-factor authentication turned off");
            }}
            onClose={() => setShowDisableOtp(false)}
          />
        )}
      </div>
    </div>
  );
}
