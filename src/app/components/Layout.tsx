import React, { useState, useRef, useEffect, useMemo } from "react";
import { LanguageSwitcher } from "../i18n/LanguageSwitcher";
import {
  Home, Users, LogOut, Bell, BookOpen, Key, CreditCard,
  UserCheck, HardDrive, Heart, Stethoscope, FileText,
  Wallet, Car, Camera, Folder, TrendingUp, Copy,
  FolderOpen, Star, Shield, Settings, AlertCircle, MessageCircle,
  Briefcase, Plane, MapPin, Baby, Search, PanelLeftClose, PanelLeft,
  ShieldCheck, ChevronRight, ArrowLeft, X, Menu, Activity, PawPrint, Gem, Zap, ShieldAlert, Calendar, ReceiptText, Umbrella,
  HelpCircle, Lock
} from "lucide-react";
import { GuideTour } from "./guide/GuideTour";
import { isNewAccount, isTourSeen, startTour } from "./guide/guideStore";
import { useAuth } from "../context/AuthContext";
import fpdSquareLogo from "../../imports/FPD_mark_square.png";
import { FpdLogo } from "./FpdLogo";
import { VaultClone } from "./VaultClone";
import { InstallApp } from "./InstallApp";
import { OfflineBanner } from "./OfflineBanner";
import { StoredImage } from "./StoredImage";
import { useOnline } from "../hooks/useNetStatus";
import { useDemo } from "../context/DemoContext";
import { usePlatform, hiddenPages } from "../services/platform";

export type PageId =
  | "dashboard"
  | "file-cabinet"
  | "legacy-vault" | "storage-usage"
  | "final-wishes" | "wills-trusts" | "medical-info" | "financial-records" | "insurance-policies" | "receipts-expenses"
  | "personal-assets" | "family-memories" | "organize" | "calendar"
  | "family-friends"
  | "contacts-legacy" | "contacts-guardian"
  | "affiliate" | "digital-diary" | "password-manager" | "subscription-manager"
  | "messages-loved-ones" | "vital-clone"
  | "legacy-continuation" | "white-glove" | "waiver-sign" | "account-settings"
  | "fpd-ai"
  | "job-history" | "daycare-info" | "id-keeper" | "favorite-places" | "travel-planner" | "kids-activities"
  | "warranties" | "pet-records" | "utilities"
  | "disaster-recovery";

type NavItem = { id: PageId; label: string; icon: React.ReactNode; badge?: string; highlight?: boolean };
type NavGroup = { label: string; items: NavItem[] };

const navGroups: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { id: "dashboard", label: "Dashboard", icon: <Home size={16}/> },
      { id: "fpd-ai", label: "Ask Carlos", icon: <MessageCircle size={16}/> },
      { id: "contacts-legacy",    label: "Legacy Contacts",    icon: <ShieldCheck size={16}/> },
      { id: "contacts-guardian",  label: "Guardian Contacts",  icon: <UserCheck size={16}/> },
    ],
  },
  {
    label: "Digital File Cabinet",
    items: [
      { id: "file-cabinet", label: "File Cabinet", icon: <FolderOpen size={16}/>, highlight: true },
      { id: "organize", label: "Reminders", icon: <Bell size={16}/> },
      { id: "calendar", label: "Calendar", icon: <Calendar size={16}/> },
    ],
  },
  {
    label: "Wishes & Trusts",
    items: [
      { id: "final-wishes", label: "Final Wishes",            icon: <Heart size={16}/> },
      { id: "wills-trusts", label: "Wills and Living Trusts",  icon: <FileText size={16}/> },
    ],
  },
  {
    label: "Life Records",
    items: [
      { id: "medical-info",      label: "Medical Info",       icon: <Stethoscope size={16}/> },
      { id: "financial-records", label: "Financial Records",  icon: <Wallet size={16}/> },
      { id: "insurance-policies", label: "Insurance Policies", icon: <Umbrella size={16}/> },
      { id: "receipts-expenses", label: "Receipts & Expenses", icon: <ReceiptText size={16}/> },
      { id: "personal-assets",   label: "Assets & Property",  icon: <Car size={16}/> },
      { id: "utilities",         label: "Utilities",          icon: <Zap size={16}/> },
      { id: "family-memories",   label: "Family & Memories",  icon: <Camera size={16}/> },
      { id: "pet-records",       label: "Pet Records",        icon: <PawPrint size={16}/> },
      { id: "messages-loved-ones", label: "Messages to Loved Ones", icon: <Heart size={16}/> },
      { id: "digital-diary",     label: "Digital Diary",      icon: <BookOpen size={16}/> },
      { id: "job-history",       label: "Job History",        icon: <Briefcase size={16}/> },
      { id: "id-keeper",         label: "ID Keeper",          icon: <CreditCard size={16}/> },
      { id: "warranties",        label: "Warranties",         icon: <Shield size={16}/> },
      { id: "travel-planner",    label: "Travel Planner",     icon: <Plane size={16}/> },
      { id: "favorite-places",   label: "Favorite Places",    icon: <MapPin size={16}/> },
    ],
  },
  {
    label: "Family Life",
    items: [
      { id: "daycare-info",    label: "Daycare Information", icon: <Baby size={16}/> },
      { id: "kids-activities", label: "Kids' Activities",    icon: <Star size={16}/> },
    ],
  },
  {
    label: "People & Contacts",
    items: [
      { id: "family-friends",     label: "Family & Friends",   icon: <Users size={16}/> },
    ],
  },
  {
    label: "Security & Account",
    items: [
      { id: "password-manager",     label: "Password Manager",       icon: <Key size={16}/> },
      { id: "subscription-manager", label: "Auto Pay & Subs",        icon: <CreditCard size={16}/> },
      { id: "legacy-continuation",  label: "Activate Legacy Access", icon: <Shield size={16}/> },
      { id: "disaster-recovery",    label: "Disaster Protection",    icon: <ShieldAlert size={16}/> },
    ],
  },
  {
    label: "Billing & Earn",
    items: [
      { id: "account-settings", label: "Account & Profile",  icon: <Settings size={16}/> },
      { id: "storage-usage", label: "Usage & Billing",   icon: <HardDrive size={16}/> },
      { id: "affiliate",     label: "Affiliate Program", icon: <TrendingUp size={16}/> },
      { id: "white-glove",   label: "White Glove Service", icon: <Gem size={16}/> },
      { id: "vital-clone",   label: "Vital Clone", icon: <Activity size={16}/> },
    ],
  },
];

/* Flattened lookup: page → { group, item } — powers the top-bar title/eyebrow */
const pageMeta: Record<string, { group: string; label: string }> = {};
navGroups.forEach(g => g.items.forEach(i => { pageMeta[i.id] = { group: g.label, label: i.label }; }));
pageMeta["waiver-sign"] = { group: "Concierge", label: "Sign Authorization Waiver" };

/* ── Royal Vault Blue palette (logo-matched) ── */
const BG       = "#070A12";
const SIDEBAR   = "linear-gradient(180deg,#0A1020 0%,#070A12 100%)";
const PANEL    = "#101728";
const BORDER   = "rgba(91,110,225,0.18)";
const BORDER_S = "rgba(91,110,225,0.26)";
const TEXT     = "#FFFFFF";
const SOFT     = "#B8C8E0";
const MUTED    = "#8A9AB8";
const FAINT    = "#5A6A88";
const HILITE   = "#5BA7D6";
const ACCENT   = "#5B6EE1";
const ACCENT2  = "#7E6BD8";
const SUCCESS  = "#48BB78";
const WARN     = "#F6AD55";

/** Works without a plan: the dashboard to look at, and Account & Profile so
 *  anyone can change their password (client 12-27). */
export const OPEN_WITHOUT_PLAN = new Set<PageId>(["dashboard", "account-settings"]);

const PLAN_LABEL: Record<string, string> = {
  none: "No plan", starter: "Starter", foundation: "Foundation", family_archive: "Legacy Archive",
  legacy_pro: "Legacy Pro", legacy_vault: "Legacy Vault",
};

/* ── Shell responsive rules ──
   The shell is built from inline style objects, which cannot express a media
   query, so the phone-specific bits live here instead of in more
   `window.innerWidth` JS. `isMobile` still drives the drawer-vs-sidebar
   switch below, because that one is structural rather than stylistic.

   Safe-area insets matter most here: installed on an iPhone the app runs
   chrome-less, so without these the header sits under the Dynamic Island and
   the drawer's user card under the home indicator. They resolve to 0 in a
   normal browser tab, so these are no-ops off iOS.  */
const SHELL_CSS = `
.fpd-shell{height:100vh;height:100dvh;}
.fpd-shell .fpd-topbar{padding-top:env(safe-area-inset-top);height:calc(64px + env(safe-area-inset-top));}
.fpd-shell .fpd-drawer{padding-bottom:env(safe-area-inset-bottom);}
.fpd-shell .fpd-drawer.is-overlay{height:100vh;height:100dvh;padding-top:env(safe-area-inset-top);padding-left:env(safe-area-inset-left);}
.fpd-shell .fpd-main{padding-bottom:env(safe-area-inset-bottom);}

/* Base values live here rather than in the inline style objects, because an
   inline value would outrank the media query below and silently win. */
.fpd-shell .fpd-iconbtn{width:34px;height:34px;flex-shrink:0;}
.fpd-shell .fpd-install{height:34px;flex-shrink:0;}
.fpd-shell .fpd-title{font-size:22.5px;}
.fpd-shell .fpd-crumb{font-size:14.5px;white-space:nowrap;overflow:hidden;}

@media (max-width:640px){
  /* A 64px bar with an eight-item right cluster leaves the title ~120px.  */
  .fpd-shell .fpd-topbar{height:calc(56px + env(safe-area-inset-top));padding-left:max(12px,env(safe-area-inset-left));padding-right:max(12px,env(safe-area-inset-right));gap:10px;}
  /* The crumb only repeated the page name here, and the one-line title was
     cut to "File Cabin…" between the buttons. Title alone, up to two lines. */
  .fpd-shell .fpd-crumb{display:none;}
  .fpd-shell .fpd-title{font-size:16.5px;line-height:1.2;white-space:normal !important;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere;}
  .fpd-shell .fpd-lead{gap:8px;}
  /* Tab switchers (.seg) are copied into each page's own styles and several
     don't wrap, so a 5-tab one pushed the whole page sideways. */
  .fpd-shell .fpd-main .seg{flex-wrap:wrap;max-width:100%;}
  /* 34px is below the 44px minimum touch target. */
  .fpd-shell .fpd-iconbtn{width:44px;height:44px;}
  .fpd-shell .fpd-install{height:44px;padding:0 12px;}
  .fpd-shell .fpd-actions{gap:6px;}
  /* The install control stays: a phone is where installing actually matters.
     It is already icon-only below the lg breakpoint, so it costs one 44px
     square and the title truncates around it. */
}
`;

interface LayoutProps {
  currentPage: PageId;
  onNavigate: (page: PageId) => void;
  /** Top-bar Back: the previous screen, or the dashboard when there is none. */
  onBack?: () => void;
  onGoAdmin?: () => void;
  onSignOut?: () => void;
  /** Set when this user is someone's Legacy/Guardian Contact: opens /access. */
  onOpenShared?: () => void;
  /** Set while the account has no plan: every feature shows a lock and opens
   *  the plan picker instead (App.tsx), except OPEN_WITHOUT_PLAN. */
  onLocked?: () => void;
  children: React.ReactNode;
}

export function Layout({ currentPage, onNavigate, onBack, onGoAdmin, onSignOut, onOpenShared, onLocked, children }: LayoutProps) {
  const [showClone, setShowClone] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [query, setQuery] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const { unreadCount, user, notifications, markAllRead, markNotifRead, loadError, retryLoad } = useDemo();
  const online = useOnline();
  const { authUser } = useAuth();
  const uid = authUser?.id;

  /* A new account's first visit to the dashboard: run the guide tour once.
     Older accounts don't get it automatically (? still replays it). Waits for
     the account to load (user.email) so the Getting started card is on screen. */
  const tourQueued = useRef(false);
  const newAccount = isNewAccount(authUser?.created_at);
  useEffect(() => {
    if (tourQueued.current || !uid || !newAccount || !user.email || currentPage !== "dashboard" || isTourSeen(uid)) return;
    tourQueued.current = true;
    const t = setTimeout(startTour, 1200);
    return () => { clearTimeout(t); tourQueued.current = false; };
  }, [uid, newAccount, user.email, currentPage]);

  /* The ? button replays the tour from the dashboard, where its first stop is. */
  const replayTour = () => {
    if (currentPage !== "dashboard") { onNavigate("dashboard"); setTimeout(startTour, 500); }
    else startTour();
  };

  const isActive = (id: PageId) => currentPage === id;
  /* Navigate + auto-close the drawer on mobile */
  const go = (id: PageId) => { onNavigate(id); if (isMobile) setMobileOpen(false); };
  const meta = pageMeta[currentPage] ?? { group: "Overview", label: "Dashboard" };
  const storagePct = Math.min(100, Math.round((user.storageUsed / (user.storageLimit || Infinity)) * 100));

  /* Filter nav by search query */
  // Pages whose feature flag is switched off in System → Settings disappear
  // from the sidebar (App.tsx guards the page itself).
  const { flags } = usePlatform();
  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const hidden = hiddenPages(flags);
    return navGroups
      .map(g => ({ ...g, items: g.items.filter(i => !hidden.has(i.id) && (!q || i.label.toLowerCase().includes(q))) }))
      .filter(g => g.items.length > 0);
  }, [query, flags]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  /* Responsive: below 1024px the sidebar becomes an off-canvas drawer */
  useEffect(() => {
    const check = () => {
      const m = window.innerWidth < 1024;
      setIsMobile(m);
      if (m) setCollapsed(false); // drawer always shows full labels
    };
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  /* Drawer: Escape to close, and stop the page behind it from scrolling —
     without the lock, dragging over the backdrop scrolls the page underneath
     and the drawer appears to drift. Focus moves into the drawer on open and
     returns to the menu button on close. */
  useEffect(() => {
    if (!isMobile || !mobileOpen) return;

    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMobileOpen(false); };
    document.addEventListener("keydown", onKey);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    drawerRef.current?.focus();

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      menuBtnRef.current?.focus();
    };
  }, [isMobile, mobileOpen]);

  // 286px keeps every name on one line, "Messages to Loved Ones" included, even
  // when it's selected (bolder) or has a padlock, with Windows' scrollbar
  // taking about 11px (client 12-19, item 6).
  const SIDEBAR_W = collapsed ? 74 : 286;

  /* ── Single nav item renderer (shared by expanded + collapsed) ── */
  const renderItem = (item: NavItem) => {
    const active = isActive(item.id);
    return (
      <button key={item.id} onClick={() => go(item.id)}
        data-tour={`nav-${item.id}`}
        title={collapsed ? item.label : undefined}
        className="group w-full flex items-center rounded-xl transition-all"
        style={{
          gap: collapsed ? 0 : 10,
          justifyContent: collapsed ? "center" : "flex-start",
          padding: collapsed ? "10px 0" : "8.5px 11px",
          background: active ? `linear-gradient(135deg, rgba(91,110,225,0.95), rgba(91,110,225,0.72))` : "transparent",
          color: active ? TEXT : SOFT,
          boxShadow: active ? "0 6px 18px -6px rgba(91,110,225,0.7)" : "none",
          border: active ? `1px solid ${BORDER_S}` : "1px solid transparent",
          position: "relative",
        }}
        onMouseEnter={e => { if (!active) e.currentTarget.style.background = "rgba(91,110,225,0.12)"; }}
        onMouseLeave={e => { if (!active) e.currentTarget.style.background = "transparent"; }}>
        <span style={{ flexShrink: 0, color: "#FFFFFF", display: "flex" }}>{item.icon}</span>
        {/* A long name wraps onto a second line rather than being cut off with
            "…"; at 286px none of today's names needs to. */}
        {!collapsed && <span style={{ fontSize: 16, fontWeight: active ? 650 : 500, flex: 1, minWidth: 0, textAlign: "left", lineHeight: 1.3, overflowWrap: "break-word" }}>{item.label}</span>}
        {!collapsed && onLocked && !OPEN_WITHOUT_PLAN.has(item.id) && <Lock size={13} aria-label="Needs a plan" style={{ color: MUTED, flexShrink: 0 }}/>}
        {!collapsed && !onLocked && item.badge && (
          <span style={{
            fontSize: 11, fontWeight: 700, letterSpacing: "0.02em", flexShrink: 0,
            background: active ? "rgba(255,255,255,0.22)" : "rgba(91,110,225,0.25)",
            color: active ? "#FFFFFF" : "#6FAE8B", padding: "2px 6px", borderRadius: 99,
          }}>{item.badge}</span>
        )}
      </button>
    );
  };

  return (
    <div className="fpd-shell flex overflow-hidden" style={{ background: BG, fontFamily: "var(--font-body)" }}>
      <style>{SHELL_CSS}</style>

      {/* Mobile drawer backdrop */}
      {isMobile && mobileOpen && (
        <div onClick={() => setMobileOpen(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(3,6,12,0.6)", backdropFilter: "blur(2px)", zIndex: 65 }}/>
      )}

      {/* ───────── Sidebar ───────── */}
      <aside
        ref={drawerRef}
        tabIndex={-1}
        aria-label="Sections"
        aria-hidden={isMobile && !mobileOpen}
        className={`fpd-drawer flex flex-col flex-shrink-0${isMobile ? " is-overlay" : ""}`}
        style={{
        /* Phones: the drawer overlays the page, so it can be wider than the
           desktop column; at 264px "Messages to Loved Ones", "Pet Emergency
           Contacts" and "Activate Legacy Access" were cut off with "…". */
        width: isMobile ? "min(300px, 86vw)" : SIDEBAR_W, background: SIDEBAR, borderRight: `1px solid ${BORDER}`,
        outline: "none",
        transition: "width 0.22s cubic-bezier(.4,0,.2,1), transform 0.25s cubic-bezier(.4,0,.2,1)",
        ...(isMobile ? {
          /* height comes from `.fpd-drawer.is-overlay` so it can carry a
             100vh fallback ahead of 100dvh; an inline value would win both. */
          position: "fixed", top: 0, left: 0, zIndex: 70,
          transform: mobileOpen ? "translateX(0)" : "translateX(-100%)",
          boxShadow: mobileOpen ? "8px 0 60px rgba(0,0,0,0.6)" : "none",
        } : {}),
      }}>
        {/* Brand */}
        <div className="flex flex-shrink-0" style={{
          minHeight: 64, padding: collapsed ? "8px 0" : "14px 16px",
          alignItems: "center",
          justifyContent: collapsed ? "center" : "flex-start",
          borderBottom: `1px solid ${BORDER}`,
        }}>
          {collapsed ? (
            /* Collapsed rail — whole logo in a square, never cropped/distorted */
            <div style={{
              width: 52, height: 52, borderRadius: 12, flexShrink: 0,
              background: "rgba(91,110,225,0.14)", border: `1px solid ${BORDER}`,
              display: "flex", alignItems: "center", justifyContent: "center",
              boxShadow: "0 0 18px rgba(91,110,225,0.35)",
            }}>
              <img src={fpdSquareLogo} alt="Final Pass Down"
                style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: 10 }}/>
            </div>
          ) : (
            /* Expanded — the full logo lockup, tagline as readable live text */
            <FpdLogo width={220} glow/>
          )}
        </div>

        {/* Search */}
        {!collapsed && (
          <div className="flex-shrink-0" style={{ padding: "12px 12px 6px" }}>
            <div className="flex items-center gap-2" style={{
              background: "rgba(91,110,225,0.08)", border: `1px solid ${BORDER}`,
              borderRadius: 10, padding: "0 10px", height: 36,
            }}>
              <Search size={14} style={{ color: MUTED, flexShrink: 0 }}/>
              <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search sections…"
                style={{ background: "transparent", border: "none", outline: "none", color: TEXT, fontSize: 15.5, width: "100%", fontFamily: "var(--font-body)" }}/>
              {query && <button onClick={() => setQuery("")} style={{ color: MUTED, display: "flex" }}><X size={13}/></button>}
            </div>
          </div>
        )}

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto fpd-scroll" style={{ padding: collapsed ? "8px 12px" : "6px 10px 12px" }}>
          {filteredGroups.map(group => (
            <div key={group.label} style={{ marginBottom: collapsed ? 6 : 14 }}>
              {!collapsed && (
                <div style={{ fontSize: 14, fontWeight: 600, color: FAINT, padding: "0 11px 8px" }}>
                  {group.label}
                </div>
              )}
              <div className="flex flex-col" style={{ gap: 2 }}>
                {group.items.map(renderItem)}
              </div>
            </div>
          ))}
          {filteredGroups.length === 0 && (
            <div style={{ color: MUTED, fontSize: 15, textAlign: "center", padding: "24px 8px" }}>
              No sections match “{query}”.
            </div>
          )}
        </nav>

        {/* Footer — Vault Clone + user card */}
        <div className="flex-shrink-0" style={{ borderTop: `1px solid ${BORDER}`, padding: collapsed ? "10px 12px" : "12px" }}>
          {/* On phones the top bar has no room, so the language is in the menu. */}
          {isMobile && <div style={{ marginBottom: 8 }}><LanguageSwitcher wide/></div>}
          {onOpenShared && (
            <button onClick={onOpenShared} title={collapsed ? "Shared with me" : undefined}
              className="w-full flex items-center rounded-xl transition-all"
              style={{
                gap: collapsed ? 0 : 10, justifyContent: collapsed ? "center" : "flex-start",
                padding: collapsed ? "10px 0" : "9px 11px", marginBottom: 8,
                background: "rgba(217,154,107,0.1)", border: `1px solid ${BORDER}`, color: SOFT,
              }}
              onMouseEnter={e => e.currentTarget.style.background = "rgba(217,154,107,0.2)"}
              onMouseLeave={e => e.currentTarget.style.background = "rgba(217,154,107,0.1)"}>
              <Users size={16} style={{ color: "#D99A6B", flexShrink: 0 }}/>
              {!collapsed && <span style={{ fontSize: 15.5, fontWeight: 600 }}>Shared with me</span>}
            </button>
          )}
          <button onClick={() => onLocked ? onLocked() : setShowClone(true)} title={collapsed ? "Legacy Vault Export" : undefined}
            className="w-full flex items-center rounded-xl transition-all"
            style={{
              gap: collapsed ? 0 : 10, justifyContent: collapsed ? "center" : "flex-start",
              padding: collapsed ? "10px 0" : "9px 11px", marginBottom: 8,
              background: "rgba(91,110,225,0.1)", border: `1px solid ${BORDER}`, color: SOFT,
            }}
            onMouseEnter={e => e.currentTarget.style.background = "rgba(91,110,225,0.2)"}
            onMouseLeave={e => e.currentTarget.style.background = "rgba(91,110,225,0.1)"}>
            <Copy size={16} style={{ color: "#6FAE8B", flexShrink: 0 }}/>
            {!collapsed && <span style={{ fontSize: 15.5, fontWeight: 600 }}>Legacy Vault Export</span>}
          </button>

          {collapsed ? (
            <button onClick={() => onNavigate("account-settings")} title={`${user.name} · Account`}
              className="w-full flex justify-center">
              <div className="flex items-center justify-center rounded-full overflow-hidden" style={{ width: 36, height: 36, background: `linear-gradient(135deg,${ACCENT},${ACCENT2})`, color: "#fff", fontSize: 15, fontWeight: 700 }}>
                {user.photoUrl ? <StoredImage src={user.photoUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }}/> : user.avatar}
              </div>
            </button>
          ) : (
            <div className="flex items-center gap-2.5 rounded-xl" style={{ padding: "8px 9px", background: "rgba(91,110,225,0.07)", border: `1px solid ${BORDER}` }}>
              <div className="flex items-center justify-center rounded-full flex-shrink-0 overflow-hidden" style={{ width: 34, height: 34, background: `linear-gradient(135deg,${ACCENT},${ACCENT2})`, color: "#fff", fontSize: 15, fontWeight: 700 }}>
                {user.photoUrl ? <StoredImage src={user.photoUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }}/> : user.avatar}
              </div>
              <div style={{ flex: 1, minWidth: 0, lineHeight: 1.25 }}>
                <div translate="no" style={{ fontSize: 15.5, fontWeight: 650, color: TEXT, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{user.name}</div>
                <div style={{ fontSize: 14, color: "#6FAE8B" }}>{PLAN_LABEL[user.plan] ?? user.plan}</div>
              </div>
              <button onClick={onSignOut} title="Sign out" style={{ color: MUTED, display: "flex", flexShrink: 0 }}
                onMouseEnter={e => e.currentTarget.style.color = "#FC8181"} onMouseLeave={e => e.currentTarget.style.color = MUTED}>
                <LogOut size={15}/>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* ───────── Main ───────── */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar. position + z-index lift it above <main>: the blur makes the
            bar its own layer, and <main> (position:relative) comes later in
            the page, so without this the notifications panel opened *under*
            the page content and the bell looked dead. 50 stays below the
            phone drawer's backdrop (65) and the drawer itself (70). */}
        <header className="fpd-topbar flex items-center justify-between gap-4 flex-shrink-0" style={{
          position: "relative", zIndex: 50,
          padding: "0 22px", background: "rgba(7,10,18,0.82)",
          borderBottom: `1px solid ${BORDER}`, backdropFilter: "blur(12px)",
        }}>
          <div className="fpd-lead flex items-center gap-3 min-w-0">
            <button ref={menuBtnRef}
              onClick={() => isMobile ? setMobileOpen(o => !o) : setCollapsed(c => !c)}
              title={isMobile ? "Menu" : collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-label={isMobile ? "Menu" : collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={isMobile ? mobileOpen : undefined}
              className="fpd-iconbtn flex items-center justify-center rounded-lg"
              style={{ background: "rgba(91,110,225,0.1)", border: `1px solid ${BORDER}`, color: "#6FAE8B" }}>
              {isMobile ? <Menu size={16}/> : collapsed ? <PanelLeft size={16}/> : <PanelLeftClose size={16}/>}
            </button>
            {onBack && currentPage !== "dashboard" && (
              <button onClick={onBack} title="Back" aria-label="Back"
                className="fpd-iconbtn flex items-center justify-center gap-1 rounded-lg flex-shrink-0"
                style={{ background: "rgba(91,110,225,0.1)", border: `1px solid ${BORDER}`, color: TEXT, padding: isMobile ? undefined : "0 12px", width: isMobile ? undefined : "auto", fontSize: 15, fontWeight: 600 }}>
                <ArrowLeft size={16}/>{!isMobile && <span>Back</span>}
              </button>
            )}
            <div style={{ minWidth: 0 }}>
              <div className="fpd-crumb flex items-center gap-1.5" style={{ color: FAINT }}>
                <span>{meta.group}</span><ChevronRight size={10}/><span style={{ color: "#6FAE8B" }}>{meta.label}</span>
              </div>
              <h1 className="fpd-title" style={{ fontWeight: 600, color: TEXT, lineHeight: 1.2, letterSpacing: "-0.01em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{meta.label}</h1>
            </div>
          </div>

          <div className="fpd-actions flex items-center gap-2.5 flex-shrink-0">
            <div className="hidden md:block" style={{ color: MUTED, fontSize: 15, whiteSpace: "nowrap" }}>
              {new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
            </div>
            {/* Honest status. This pill used to read "Vault Active" in green
                even with the network down and nothing able to save. Without a
                plan it says so, and opens the plan picker. */}
            {onLocked ? (
              <button onClick={onLocked} className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full"
                style={{ background: "rgba(91,110,225,0.14)", border: "1px solid rgba(91,110,225,0.38)" }}>
                <Lock size={12} color="#8FA0F0"/>
                <span style={{ color: "#C9D2F7", fontSize: 14.5, fontWeight: 600 }}>Not active yet</span>
              </button>
            ) : (
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full" style={{ background: online ? "rgba(72,187,120,0.1)" : "rgba(246,173,85,0.12)", border: `1px solid ${online ? "rgba(72,187,120,0.25)" : "rgba(246,173,85,0.28)"}` }}>
              <div style={{ width: 5, height: 5, borderRadius: "50%", background: online ? SUCCESS : WARN, boxShadow: `0 0 6px ${online ? SUCCESS : WARN}` }}/>
              <span style={{ color: online ? "#D99A6B" : "#F3D9B8", fontSize: 14.5, fontWeight: 600 }}>{online ? "Vault Active" : "Offline"}</span>
            </div>
            )}

            {!isMobile && <LanguageSwitcher/>}
            <InstallApp />

            {onGoAdmin && (
              <button onClick={onGoAdmin} title="Admin portal" aria-label="Admin portal"
                className="fpd-iconbtn flex items-center justify-center rounded-lg"
                style={{ background: "rgba(91,110,225,0.1)", border: `1px solid ${BORDER}`, color: "#6FAE8B" }}
                onMouseEnter={e => e.currentTarget.style.background = "rgba(91,110,225,0.2)"} onMouseLeave={e => e.currentTarget.style.background = "rgba(91,110,225,0.1)"}>
                <ShieldCheck size={16}/>
              </button>
            )}

            {/* Guide tour replay. On phones only on the dashboard, where there is
                no Back button: elsewhere it squeezed the page title to ~60px. */}
            {(!isMobile || currentPage === "dashboard") && <button onClick={replayTour} title="Take the tour" aria-label="Take the tour" data-tour="help"
              className="fpd-iconbtn flex items-center justify-center rounded-lg"
              style={{ background: "rgba(91,110,225,0.1)", border: `1px solid ${BORDER}`, color: "#6FAE8B" }}
              onMouseEnter={e => e.currentTarget.style.background = "rgba(91,110,225,0.2)"} onMouseLeave={e => e.currentTarget.style.background = "rgba(91,110,225,0.1)"}>
              <HelpCircle size={16}/>
            </button>}

            {/* Notifications */}
            <div className="relative" ref={notifRef}>
              <button onClick={() => setNotifOpen(o => !o)}
                title="Notifications"
                aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
                className="fpd-iconbtn relative flex items-center justify-center rounded-lg"
                style={{ background: "rgba(91,110,225,0.1)", border: `1px solid ${BORDER}`, color: "#6FAE8B" }}>
                <Bell size={16}/>
                {unreadCount > 0 && (
                  <span className="absolute flex items-center justify-center rounded-full" style={{ top: -5, right: -5, minWidth: 16, height: 16, padding: "0 4px", background: "#E53E3E", color: "#fff", fontSize: 11, fontWeight: 700, border: `2px solid ${BG}` }}>
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute rounded-2xl fpd-fade-in-up" style={{ top: "calc(100% + 10px)", right: 0, width: "min(340px, calc(100vw - 32px))", maxWidth: "calc(100vw - 32px)", background: PANEL, border: `1px solid ${BORDER_S}`, boxShadow: "0 24px 60px rgba(0,0,0,0.6)", zIndex: 60, overflow: "hidden" }}>
                  <div className="flex items-center justify-between" style={{ padding: "13px 15px", borderBottom: `1px solid ${BORDER}` }}>
                    <span style={{ fontSize: 16, fontWeight: 700, color: TEXT }}>Notifications</span>
                    {unreadCount > 0 && <button onClick={markAllRead} style={{ fontSize: 14, color: "#6FAE8B", fontWeight: 600 }}>Mark all read</button>}
                  </div>
                  <div className="fpd-scroll" style={{ maxHeight: 360, overflowY: "auto" }}>
                    {notifications.length === 0 && <div style={{ padding: 24, textAlign: "center", color: MUTED, fontSize: 15 }}>You're all caught up.</div>}
                    {notifications.slice(0, 12).map(n => (
                      <button key={n.id} onClick={() => markNotifRead(n.id)} className="w-full flex gap-2.5 text-left transition-colors"
                        style={{ padding: "11px 15px", borderBottom: `1px solid ${BORDER}`, background: n.read ? "transparent" : "rgba(91,110,225,0.06)" }}
                        onMouseEnter={e => e.currentTarget.style.background = "rgba(91,110,225,0.12)"}
                        onMouseLeave={e => e.currentTarget.style.background = n.read ? "transparent" : "rgba(91,110,225,0.06)"}>
                        <div style={{ width: 7, height: 7, borderRadius: "50%", marginTop: 5, flexShrink: 0, background: n.read ? "transparent" : ACCENT2 }}/>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 15.5, fontWeight: 600, color: TEXT }}>{n.title}</div>
                          <div style={{ fontSize: 14.5, color: MUTED, lineHeight: 1.45, marginTop: 1 }}>{n.message}</div>
                          <div style={{ fontSize: 12.5, color: FAINT, fontFamily: "var(--font-mono)", marginTop: 3 }}>{n.time}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Storage pill */}
            <button onClick={() => onNavigate("storage-usage")} title="Usage & Billing"
              className="hidden lg:flex items-center gap-2 rounded-lg" style={{ padding: "6px 11px", background: "rgba(91,110,225,0.08)", border: `1px solid ${BORDER}` }}>
              <HardDrive size={14} style={{ color: storagePct >= 90 ? "#F6AD55" : "#6FAE8B" }}/>
              <div style={{ width: 64 }}>
                <div style={{ height: 4, borderRadius: 99, background: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${storagePct}%`, borderRadius: 99, background: storagePct >= 90 ? "linear-gradient(90deg,#5B6EE1,#F6AD55)" : `linear-gradient(90deg,${ACCENT},${ACCENT2})` }}/>
                </div>
              </div>
              <span style={{ fontSize: 14.5, color: SOFT, whiteSpace: "nowrap" }}>{storagePct}%</span>
            </button>
          </div>
        </header>
        <OfflineBanner />
        {loadError && (
          <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "10px 16px",
            background: "rgba(208,107,107,0.12)", borderBottom: "1px solid rgba(208,107,107,0.35)", color: "#F2C6C6", fontSize: 15 }}>
            <span style={{ flex: 1, minWidth: 220 }}>{loadError}</span>
            <button onClick={retryLoad} style={{ padding: "6px 14px", borderRadius: 10, border: "1px solid rgba(242,198,198,0.4)",
              background: "transparent", color: "#F2C6C6", fontWeight: 600, cursor: "pointer" }}>Try again</button>
          </div>
        )}

        {/* Page */}
        <main className="fpd-main flex-1 overflow-y-auto fpd-scroll relative" style={{ background: BG }}>
          {children}
        </main>
      </div>

      {showClone && <VaultClone onClose={() => setShowClone(false)} mode="clone"/>}
      <GuideTour uid={uid}/>
    </div>
  );
}
