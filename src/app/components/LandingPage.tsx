import React, { useState, useEffect, useRef } from "react";
import { LanguageSwitcher } from "../i18n/LanguageSwitcher";
import { useLocation, useNavigate } from "react-router";
import { useWLPackages } from "../context/WLPackagesContext";
import type { WLPackage } from "../services/wlPackages";
import { publicApi } from "../services/publicApi";
import { PLAN_FEATURES, useProducts } from "../utils/planCatalog";
import { useAdminFetch } from "../hooks/useAdminFetch";
import { usePlatform } from "../services/platform";
import {
  Shield, Lock, Archive, Users, ArrowRight, CheckCircle2, Heart,
  KeyRound, Camera, Menu, X, Play, ChevronRight, ChevronDown,
  Handshake, Mail, Phone,
  Star, Building2, Scale, Landmark, TrendingUp,
  Stethoscope, Wallet, Car, Folder, Globe, Zap, Eye, FileText,
  Bell, Calendar, Award, PawPrint, Video, DollarSign, HardDrive,
  BarChart3, Layers, ShieldAlert, BookOpen, Download, Share, SquarePlus,
  MessageSquare, Send, Info, LifeBuoy, Wrench, Briefcase, ShieldCheck,
} from "lucide-react";
import { FpdLogo } from "./FpdLogo";
import { SiteAdBanner } from "./ads/AdBanner";
import { usePwaInstall } from "../hooks/usePwaInstall";
import { FPD_EMAIL, FPD_EMAIL_DIRECTORY } from "../utils/fpdEmails";

/* ── Royal Vault Blue palette ─────────────────────────────────── */
const BG = "#070A12";
const CARD = "#101728";
const PRIMARY = "#7E6BD8";
const ACCENT = "#5B6EE1";
const HILITE = "#5BA7D6";
const TEXT = "#F0F0F5";
const SOFT = "#B8C8E0";
const MUTED = "#A3ADC9";
const FAINT = "#5A6A88";
/* premium concierge accent — a violet that harmonizes with Royal Vault Blue */
const VIOLET = "#7E6BD8";
const VIOLET_SOFT = "#7E6BD8";

const DISPLAY: React.CSSProperties = { fontFamily: "var(--font-display)" };
const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };

/* Reveals a block of text top-to-bottom: each element waits for the one
   before it to fully finish before it starts (no overlap). */
const SEQ_STEP_MS = 420;
function seq(i: number): React.CSSProperties {
  return { animationDelay: `${i * SEQ_STEP_MS}ms` };
}

/* ── Swappable media backdrop ─────────────────────────────────────
   Renders a branded gradient placeholder always; a lightweight poster
   image paints instantly, and the <video> only mounts/streams once the
   backdrop is eager (hero) or scrolls near the viewport — so the page
   loads fast on any device (see public/media). Poster defaults to the
   `.jpg` alongside a `.mp4` src, so callers rarely pass it explicitly. */
function MediaBackdrop({ src, poster, tone = "blue", overlay = 0.55, showPlay = false, eager = false }:
  { src?: string; poster?: string; tone?: "blue" | "deep" | "warm"; overlay?: number; showPlay?: boolean; eager?: boolean }) {
  const gradients: Record<string, string> = {
    blue: "radial-gradient(120% 130% at 25% 15%, rgba(91,110,225,0.38), transparent 58%), radial-gradient(100% 110% at 85% 90%, rgba(91,110,225,0.26), transparent 55%), linear-gradient(160deg,#0C1630,#070A12)",
    deep: "radial-gradient(120% 130% at 80% 10%, rgba(46,75,176,0.42), transparent 60%), radial-gradient(90% 90% at 10% 100%, rgba(91,110,225,0.20), transparent 55%), linear-gradient(160deg,#080D1C,#05070E)",
    warm: "radial-gradient(120% 120% at 30% 20%, rgba(91,167,214,0.28), transparent 55%), radial-gradient(100% 100% at 90% 80%, rgba(91,110,225,0.30), transparent 55%), linear-gradient(160deg,#0B1226,#070A12)",
  };
  const effPoster = poster ?? (src && /\.mp4$/.test(src) ? src.replace(/\.mp4$/, ".jpg") : undefined);
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(eager);
  useEffect(() => {
    if (active || !src || typeof IntersectionObserver === "undefined") return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setActive(true); io.disconnect(); }
    }, { rootMargin: "500px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [active, src]);
  return (
    <div ref={ref} style={{ position: "absolute", inset: 0, overflow: "hidden", background: gradients[tone] }}>
      <div style={{ position: "absolute", inset: 0, backgroundImage: "linear-gradient(rgba(91,110,225,0.06) 1px,transparent 1px),linear-gradient(90deg,rgba(91,110,225,0.06) 1px,transparent 1px)", backgroundSize: "44px 44px", opacity: 0.5 }} />
      {effPoster && (
        <div style={{ position: "absolute", inset: 0, backgroundImage: `url(${effPoster})`, backgroundSize: "cover", backgroundPosition: "center" }} />
      )}
      {showPlay && (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
          <div className="flex items-center justify-center rounded-full" style={{ width: 72, height: 72, background: "rgba(91,110,225,0.22)", border: "1px solid rgba(91,167,214,0.4)", backdropFilter: "blur(4px)" }}>
            <Play size={26} color="#FFFFFF" style={{ marginLeft: 4 }} />
          </div>
        </div>
      )}
      {src && active && (
        <video autoPlay loop muted playsInline poster={effPoster} preload="auto"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}>
          <source src={src} type="video/mp4" />
        </video>
      )}
      <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, rgba(7,10,18,0.35) 0%, rgba(7,10,18,${overlay}) 60%, ${BG} 100%)` }} />
    </div>
  );
}

/* ── primitives ───────────────────────────────────────────────── */
function Kicker({ children, tone = "blue", className, style }: { children: React.ReactNode; tone?: "blue" | "violet"; className?: string; style?: React.CSSProperties }) {
  const c = tone === "violet" ? VIOLET : ACCENT;
  const t = tone === "violet" ? VIOLET_SOFT : HILITE;
  return (
    <div className={`fpd-kicker inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full ${className ?? ""}`}
      style={{ background: tone === "violet" ? "rgba(126,107,216,0.10)" : "rgba(91,110,225,0.10)", border: `1px solid ${tone === "violet" ? "rgba(126,107,216,0.28)" : "rgba(91,110,225,0.28)"}`, ...style }}>
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: c, boxShadow: `0 0 8px ${c}`, flexShrink: 0 }} />
      <span className="fpd-kicker-text" style={{ color: t, textTransform: "uppercase", textAlign: "center", ...MONO }}>{children}</span>
    </div>
  );
}

function SectionHead({ kicker, title, sub, tone }: { kicker: string; title: React.ReactNode; sub?: string; tone?: "blue" | "violet" }) {
  return (
    <div className="text-center mb-14 flex flex-col items-center">
      <Kicker tone={tone} className="fpd-seq" style={seq(0)}>{kicker}</Kicker>
      <h2 className="fpd-seq" style={{ ...DISPLAY, fontSize: "clamp(2.5rem,5.3vw,4rem)", fontWeight: 700, color: TEXT, margin: "18px 0 14px", lineHeight: 1.12, letterSpacing: "-0.02em", maxWidth: 820, ...seq(1) }}>{title}</h2>
      {sub && <p className="fpd-seq" style={{ color: MUTED, fontSize: 21.5, maxWidth: 620, lineHeight: 1.7, ...seq(2) }}>{sub}</p>}
    </div>
  );
}

/* Full-bleed page-header banner (image backdrop + kicker/title/sub) used at the
   top of secondary pages, mirroring the Hero's treatment at a shorter height. */
function PageBanner({ poster, tone = "blue", overlay = 0.55, kicker, title, sub, kickerTone, minHeight = "62vh" }:
  { poster: string; tone?: "blue" | "deep" | "warm"; overlay?: number; kicker: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; kickerTone?: "blue" | "violet"; minHeight?: string }) {
  return (
    <header className="relative flex items-center justify-center" style={{ minHeight }}>
      <MediaBackdrop poster={poster} tone={tone} overlay={overlay} />
      {/* pt-28 on phones: the fixed top bar is ~76px, so py-16 put the kicker
          right against it. */}
      <div className="relative max-w-4xl mx-auto w-full px-6 pt-28 pb-16 sm:py-28 text-center flex flex-col items-center">
        <Kicker tone={kickerTone} className="fpd-seq" style={seq(0)}>{kicker}</Kicker>
        <h1 className="fpd-seq" style={{ ...DISPLAY, fontSize: "clamp(2.5rem,5.3vw,4rem)", fontWeight: 700, color: TEXT, margin: "18px 0 14px", lineHeight: 1.12, letterSpacing: "-0.02em", maxWidth: 820, ...seq(1) }}>{title}</h1>
        {sub && <p className="fpd-seq" style={{ color: MUTED, fontSize: 21.5, maxWidth: 620, lineHeight: 1.7, ...seq(2) }}>{sub}</p>}
      </div>
    </header>
  );
}

function PrimaryBtn({ children, onClick, large, compact, className, style }: { children: React.ReactNode; onClick?: () => void; large?: boolean; compact?: boolean; className?: string; style?: React.CSSProperties }) {
  return (
    <button onClick={onClick} className={`fpd-shine inline-flex items-center gap-2 rounded-xl fpd-btn-lift ${className ?? ""}`}
      style={{ padding: large ? "15px 30px" : compact ? "9px 16px" : "12px 24px", fontSize: large ? 20 : compact ? 15 : 17.5, fontWeight: 700, color: "#fff", background: `linear-gradient(135deg,${PRIMARY},${ACCENT})`, boxShadow: "0 8px 30px rgba(91,110,225,0.45)", whiteSpace: "nowrap", ...style }}>
      {children}
    </button>
  );
}
function GhostBtn({ children, onClick, large, className, style }: { children: React.ReactNode; onClick?: () => void; large?: boolean; className?: string; style?: React.CSSProperties }) {
  return (
    <button onClick={onClick} className={`fpd-shine inline-flex items-center gap-2 rounded-xl transition-colors ${className ?? ""}`}
      style={{ padding: large ? "15px 28px" : "12px 22px", fontSize: large ? 20 : 17.5, fontWeight: 600, color: SOFT, background: "rgba(91,110,225,0.08)", border: "1px solid rgba(91,110,225,0.28)", ...style }}>
      {children}
    </button>
  );
}

function scrollToTop() {
  if (typeof window === "undefined") return;
  window.scrollTo({ top: 0, behavior: "auto" });
}

/* ── NAV ──────────────────────────────────────────────────────── */
const NAV_LINKS: [string, string][] = [
  ["About", "about"], ["How It Works", "how-it-works"], ["Features", "features"],
  ["Security", "security"], ["Pricing", "pricing"], ["Affiliates", "affiliates"],
];
/* Every text button in the desktop header shares this, so equal gaps between
   boxes read as equal gaps between words. */
const NAV_ITEM = "px-1 py-2 rounded-lg transition-colors hover:text-white flex-shrink-0";
const NAV_ITEM_STYLE: React.CSSProperties = { color: "#B0BCD6", fontSize: 15, fontWeight: 600, whiteSpace: "nowrap" };

function TopNav({ onStart, onSignIn, page, onNavigate }: { onStart: () => void; onSignIn: () => void; page: string; onNavigate: (id: string) => void }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const fn = () => setScrolled(window.scrollY > 30);
    window.addEventListener("scroll", fn); return () => window.removeEventListener("scroll", fn);
  }, []);
  const go = (id: string) => { setOpen(false); onNavigate(id); };
  return (
    <nav className="fixed top-0 inset-x-0 z-50 transition-all duration-300"
      style={{ background: scrolled ? "rgba(7,10,18,0.88)" : "linear-gradient(180deg, rgba(7,10,18,0.68) 0%, rgba(7,10,18,0.44) 60%, rgba(7,10,18,0.14) 100%)", borderBottom: scrolled ? "1px solid rgba(91,110,225,0.14)" : "1px solid transparent", backdropFilter: "blur(18px)" }}>
      {/* Desktop (xl+): logo, every link, Contact Us, Sign In and Get Started
          are siblings of ONE justify-between row with the same size and
          padding, so every gap is identical. White Glove (client, 2026-11-23),
          Partners and White Label (client, 2026-12-19: consumers shouldn't
          have to think about them) are not in the header; they are in the
          footer's Programs column. Download App sits next to Sign In, as on
          the client's other platforms. Below xl the links collapse into the
          menu and the row falls back to a spacer + small gaps. */}
      {/* Phones: the 52px logo + tagline, Get Started and the menu button were
          wider than a 360-412px screen, and .fpd-landing's overflow-x:hidden
          clipped the menu button off the right edge (client, 2026-12-04).
          Below 480px the logo, padding and button shrink so all three fit. */}
      <div className="max-w-[1440px] mx-auto flex items-center gap-1 xl:gap-0 xl:justify-between px-3 min-[480px]:px-6 py-3.5">
        <button onClick={() => go("home")} className="flex items-center flex-shrink-0" aria-label="Final Pass Down home">
          <span className="hidden min-[480px]:block"><FpdLogo variant="inline" height={52} /></span>
          <span className="min-[480px]:hidden"><FpdLogo variant="inline" height={40} /></span>
        </button>
        {NAV_LINKS.map(([l, id]) => (
          <button key={l} onClick={() => go(id)} className={`fpd-shine hidden xl:block ${NAV_ITEM} ${page === id ? "fpd-underline-on" : ""}`}
            style={{ ...NAV_ITEM_STYLE, color: page === id ? "#FFFFFF" : NAV_ITEM_STYLE.color }}>{l}</button>
        ))}
        <div className="xl:hidden flex-1" />
        <button onClick={() => go("help")} className={`fpd-shine hidden md:flex items-center gap-1.5 ${NAV_ITEM} ${page === "help" ? "fpd-underline-on" : ""}`}
          style={{ ...NAV_ITEM_STYLE, color: page === "help" ? "#FFFFFF" : NAV_ITEM_STYLE.color }}>
          <Mail size={14} /> Contact Us
        </button>
        <div className="hidden lg:block flex-shrink-0"><DownloadAppButton compact /></div>
        {/* Phones have no room here: the language is at the top of the menu. */}
        <div className="hidden sm:block flex-shrink-0"><LanguageSwitcher/></div>
        <button onClick={onSignIn} className={`fpd-shine hidden sm:block ${NAV_ITEM}`} style={NAV_ITEM_STYLE}>Sign In</button>
        <div className="flex-shrink-0"><PrimaryBtn onClick={onStart} compact className="fpd-nav-cta">Get Started</PrimaryBtn></div>
        <button className="xl:hidden flex-shrink-0 flex items-center justify-center rounded-xl ml-1" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open}
          style={{ color: TEXT, width: 42, height: 42, background: "rgba(91,110,225,0.14)", border: "1px solid rgba(91,110,225,0.35)" }}
          onClick={() => setOpen(o => !o)}>{open ? <X size={22} /> : <Menu size={22} />}</button>
      </div>
      {open && (
        /* Scrolls on short phones; Download App comes first so it and its
           instructions are on screen (they opened below the edge before). */
        <div className="xl:hidden px-6 pb-4 flex flex-col gap-1" style={{ background: "rgba(7,10,18,0.98)", borderBottom: "1px solid rgba(91,110,225,0.14)", maxHeight: "calc(100dvh - 84px)", overflowY: "auto", overscrollBehavior: "contain" }}>
          <div className="sm:hidden px-3 pt-3"><LanguageSwitcher wide/></div>
          <div className="lg:hidden px-3 pt-3 pb-2"><DownloadAppButton menu /></div>
          {NAV_LINKS.map(([l, id]) => (
            <button key={l} onClick={() => go(id)} className="fpd-shine text-left px-3 py-2.5 rounded-lg transition-colors active:bg-[rgba(91,110,225,0.28)]" style={{ color: page === id ? "#FFFFFF" : SOFT, background: page === id ? "rgba(91,110,225,0.2)" : "transparent", fontSize: 17.5, borderLeft: page === id ? "3px solid " + ACCENT : "3px solid transparent" }}>{l}</button>
          ))}
          <button onClick={() => go("help")} className="text-left flex items-center gap-2 px-3 py-2.5 rounded-lg transition-colors active:bg-[rgba(91,110,225,0.28)]" style={{ color: page === "help" ? "#FFFFFF" : SOFT, background: page === "help" ? "rgba(91,110,225,0.2)" : "transparent", fontSize: 17.5 }}><Mail size={16} /> Contact Us</button>
          <button onClick={() => { setOpen(false); onSignIn(); }} className="sm:hidden text-left px-3 py-2.5 rounded-lg transition-colors active:bg-[rgba(91,110,225,0.28)]" style={{ color: SOFT, fontSize: 17.5 }}>Sign In</button>
        </div>
      )}
    </nav>
  );
}

/* Landing-page mobile rules.
   This page is styled with Tailwind utilities plus inline style objects. An
   inline value outranks a media query, so anything that has to change with
   viewport width lives here and is kept OUT of the style objects. Scoped
   under .fpd-landing so nothing else in the app is affected. */
const LANDING_CSS = `
.fpd-hero{min-height:100vh;min-height:100dvh;padding-top:env(safe-area-inset-top);}
.fpd-hero-tag{font-size:15px;letter-spacing:0.22em;}
.fpd-kicker-text{font-size:14px;letter-spacing:0.12em;}

@media (max-width:640px){
  /* Kicker pills: at 14px / 0.12em the longer ones wrapped onto two lines,
     leaving the dot stranded at the left of a full-width box. */
  .fpd-kicker{padding:6px 12px;}
  .fpd-kicker-text{font-size:11.5px;letter-spacing:0.06em;}
  /* The hero photo is the point on desktop; on a phone a full-viewport band
     pushed the CTA under the fold and left a dead strip below it. */
  .fpd-hero{min-height:auto;}
  /* 15px at 0.22em tracking wrapped onto a second line that then sat behind
     the floating action buttons. */
  .fpd-hero-tag{font-size:12px;letter-spacing:0.14em;}
}
@media (max-width:479px){
  /* Header: room for logo + Get Started + the menu button on a phone. */
  .fpd-nav-cta{padding:8px 12px !important;font-size:14px !important;}
}
@media (max-width:399px){
  /* The homepage kicker still needs ~310px; small phones show the short form. */
  .fpd-kicker-long{display:none;}
}
`;

/* ── DOWNLOAD APP ─────────────────────────────────────────────────
   Homepage CTA to install the PWA. Chrome/Edge (desktop or Android) get
   the browser's native install dialog via `install()`; iOS gets the same
   manual "Add to Home Screen" steps as the app-shell's InstallApp button;
   any other browser that hasn't offered installability yet (or never will,
   like desktop Safari/Firefox) gets a generic pointer instead of a dead
   button. Hidden once already running standalone. */
function DownloadAppButton({ large, compact, menu }: { large?: boolean; compact?: boolean; menu?: boolean }) {
  const { available, standalone, ios, install } = usePwaInstall();
  const [help, setHelp] = useState<"ios" | "generic" | null>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!help) return;
    const onClick = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setHelp(null);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [help]);

  if (standalone) return null;

  const onClick = async () => {
    if (ios) {
      setHelp((h) => (h ? null : "ios"));
      return;
    }
    if (available) {
      await install();
      return;
    }
    setHelp((h) => (h ? null : "generic"));
  };

  return (
    <div className="relative" ref={popRef}>
      {compact ? (
        <button onClick={onClick} className="fpd-shine flex items-center gap-1.5 rounded-lg transition-colors hover:text-white"
          style={{ ...NAV_ITEM_STYLE, padding: "7px 12px", border: "1px solid rgba(91,110,225,0.35)", background: "rgba(91,110,225,0.1)" }}>
          <Download size={15} /> Download App
        </button>
      ) : (
        <GhostBtn onClick={onClick} large={large}>
          <Download size={large ? 18 : 16} /> Download App
        </GhostBtn>
      )}
      {help && (
        <div
          className={`${menu ? "" : "absolute"} text-left rounded-xl`}
          style={{
            // In the header the button sits near the right edge, so the help
            // opens leftwards. In the phone menu it opens in the menu itself,
            // pushing the links down, so it can't end up off the screen.
            ...(menu ? { marginTop: 10, width: "100%", maxWidth: 360 }
              : { top: "calc(100% + 10px)", width: "min(300px, calc(100vw - 32px))", zIndex: 60,
                  ...(compact ? { right: 0 } : { left: "50%", transform: "translateX(-50%)" }) }),
            background: "#0D1421",
            border: "1px solid rgba(91,110,225,0.18)",
            boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
            padding: 16,
          }}
        >
          <div className="flex items-start justify-between gap-2" style={{ marginBottom: 10 }}>
            <div style={{ color: TEXT, fontSize: 15, fontWeight: 600 }}>
              {help === "ios" ? "Add to Home Screen" : "Install the App"}
            </div>
            <button onClick={() => setHelp(null)} style={{ color: MUTED }} title="Close">
              <X size={14} />
            </button>
          </div>
          {help === "ios" ? (
            <>
              <p style={{ color: MUTED, fontSize: 14, lineHeight: 1.6, marginBottom: 10 }}>
                iOS installs apps by hand — Safari has no install button to press for you.
              </p>
              <div className="flex items-center gap-2" style={{ color: SOFT, fontSize: 14, marginBottom: 6 }}>
                <Share size={14} color="#6FAE8B" /> Tap Share in the browser bar
              </div>
              <div className="flex items-center gap-2" style={{ color: SOFT, fontSize: 14 }}>
                <SquarePlus size={14} color="#6FAE8B" /> Choose “Add to Home Screen”
              </div>
            </>
          ) : (
            <p style={{ color: MUTED, fontSize: 14, lineHeight: 1.6 }}>
              Look for the install icon in your browser’s address bar, or open the browser menu and choose “Install app” / “Add to Home Screen.” Safari and Firefox on desktop don’t support installing yet — try Chrome or Edge.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ── HERO ─────────────────────────────────────────────────────── */
/* No buttons in the hero (client, 2026-12-19): Get Started and Download App
   are in the header. */
function Hero(_props: { onStart: () => void; onNavigate: (id: string) => void }) {
  return (
    <header className="fpd-hero relative flex items-center">
      <MediaBackdrop src="/media/hero.mp4" tone="warm" overlay={0.5} eager />
      <div className="relative max-w-6xl mx-auto w-full px-5 sm:px-6 pt-28 pb-20 sm:py-32 text-center flex flex-col items-center">
        <div className="flex flex-col items-center">
          <Kicker className="fpd-seq" style={seq(0)}>Trusted Digital Legacy Platform<span className="fpd-kicker-long"> · Est. 2024</span></Kicker>
          <h1 className="fpd-seq" style={{ ...DISPLAY, fontSize: "clamp(2.75rem,6.5vw,5rem)", fontWeight: 800, lineHeight: 1.08, letterSpacing: "-0.03em", color: TEXT, margin: "22px 0 20px", ...seq(1) }}>
            Get Your Life Together
            <br />
            <span style={{ background: `linear-gradient(120deg,${ACCENT},${HILITE})`, WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text" }}>and Keep It</span>
            <br />That Way
          </h1>
          <p className="fpd-seq" style={{ color: SOFT, fontSize: "clamp(1.05rem,3.6vw,1.5rem)", lineHeight: 1.7, maxWidth: 640, marginBottom: 20, ...seq(2) }}>
            Final Pass Down is more than a legacy app. It is a secure, everyday life organizer built for adults, couples, and growing families.
          </p>
          <p className="fpd-seq fpd-hero-tag" style={{ color: FAINT, ...MONO, marginBottom: 8, ...seq(3) }}>PREPARE · PROTECT · PASS DOWN</p>
        </div>
      </div>
    </header>
  );
}

/* ── ABOUT ────────────────────────────────────────────────────── */
function About({ onStart }: { onStart: () => void }) {
  const points = [
    "Store every document securely in one encrypted vault",
    "Designate Legacy & Guardian Contacts",
    "Record video messages for loved ones to receive after you pass",
    "Plan your funeral, write your final wishes, answer life questions",
    "Keep medical, financial, and personal records organized",
  ];
  return (
    <>
      <PageBanner poster="/media/about-bg.jpg" tone="deep" overlay={0.6}
        kicker="Our Story" title={<>Built So Nothing<br />Important Is Ever Lost</>}
        sub="Final Pass Down exists because too many families are left piecing together a lifetime of details when it matters most." />
      <section id="about" className="relative py-16 sm:py-28 px-6">
      <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
        <div>
          <Kicker className="fpd-seq" style={seq(0)}>About Final Pass Down</Kicker>
          <h2 className="fpd-seq" style={{ ...DISPLAY, fontSize: "clamp(2.5rem,5vw,3.8rem)", fontWeight: 700, color: TEXT, lineHeight: 1.15, margin: "18px 0 20px", letterSpacing: "-0.02em", ...seq(1) }}>
            What Happens to Your<br />
            <span style={{ color: "#6FAE8B" }}>Life's Work</span> When You're Gone?
          </h2>
          <p className="fpd-seq" style={{ color: SOFT, fontSize: 20.5, lineHeight: 1.85, marginBottom: 18, ...seq(2) }}>
            Most families face chaos after a loved one passes — scrambling to find documents, discover accounts, and piece together final wishes. Final Pass Down changes everything.
          </p>
          <p className="fpd-seq" style={{ color: SOFT, fontSize: 20.5, lineHeight: 1.85, marginBottom: 28, ...seq(3) }}>
            We give you a secure digital vault to organize every aspect of your life — from wills and insurance to personal memories and final messages — then deliver it to your trusted contacts exactly when and how you decide.
          </p>
          <div className="flex flex-col gap-3 mb-8">
            {points.map((p, i) => (
              <div key={p} className="fpd-seq flex items-start gap-3" style={seq(4 + i)}>
                <CheckCircle2 size={17} color="#FFFFFF" style={{ marginTop: 2, flexShrink: 0 }} />
                <span style={{ color: MUTED, fontSize: 19, lineHeight: 1.5 }}>{p}</span>
              </div>
            ))}
          </div>
          <GhostBtn onClick={onStart} className="fpd-seq" style={seq(4 + points.length)}>Start your vault <ChevronRight size={16} /></GhostBtn>
        </div>
        <div className="relative rounded-3xl overflow-hidden" style={{ aspectRatio: "4 / 3", border: "1px solid rgba(91,110,225,0.2)", boxShadow: "0 20px 60px rgba(0,0,0,0.4)" }}>
          <MediaBackdrop src="/media/story-vault.mp4" tone="deep" overlay={0.35} showPlay />
          <div className="absolute top-4 right-4 p-5 rounded-2xl" style={{ background: "rgba(8,12,24,0.82)", border: "1px solid rgba(91,110,225,0.25)", backdropFilter: "blur(10px)" }}>
            <div style={{ ...MONO, color: "#6FAE8B", fontSize: 14, marginBottom: 4, letterSpacing: "0.08em" }}>PLATFORM COVERAGE</div>
            <div style={{ ...DISPLAY, fontSize: 40.5, fontWeight: 800, color: TEXT }}>30+</div>
            <div style={{ color: MUTED, fontSize: 16 }}>Life Categories</div>
          </div>
        </div>
      </div>
      </section>
    </>
  );
}

/* ── HOW IT WORKS ─────────────────────────────────────────────── */
const STEPS = [
  { icon: <Shield size={22} />, n: "01", title: "Create Your Account", desc: "Sign up and choose your plan. Set up multi-factor authentication and biometric security for your vault." },
  { icon: <Archive size={22} />, n: "02", title: "Build Your Vault", desc: "Upload documents, add life records across 30+ categories — everything from wills to pet care instructions." },
  { icon: <Users size={22} />, n: "03", title: "Designate Contacts", desc: "Add Legacy, Guardian, Emergency, and Pet Emergency contacts. Each verifies their identity with government-issued ID." },
  { icon: <Heart size={22} />, n: "04", title: "Your Legacy Lives On", desc: "When the time comes, your designated contacts receive exactly what you intended — securely and on your terms." },
];

function HowItWorks() {
  return (
    <>
    <PageBanner poster="/media/how-it-works-bg.jpg" tone="blue" overlay={0.6}
      kicker="How it works" title={<>Four Steps to a<br />Secure Legacy</>}
      sub="Getting started takes less than 10 minutes. Your family will thank you forever." />
    <section id="how-it-works" className="relative py-16 sm:py-28 px-6" style={{ background: "linear-gradient(180deg,#070A12,#0A1020,#070A12)" }}>
      <div className="max-w-7xl mx-auto">
        <div className="grid md:grid-cols-4 gap-5 fpd-stagger">
          {STEPS.map(s => (
            <div key={s.n} className="relative p-7 rounded-2xl glow-surface fpd-hover-lift" style={{ background: CARD, border: "1px solid rgba(91,110,225,0.16)" }}>
              <div style={{ ...DISPLAY, fontSize: 55.5, fontWeight: 800, color: "rgba(147,168,124,0.18)", lineHeight: 1, marginBottom: 8 }}>{s.n}</div>
              <div className="flex items-center justify-center rounded-xl mb-4" style={{ width: 44, height: 44, background: "rgba(91,110,225,0.14)", color: "#FFFFFF" }}>{s.icon}</div>
              <h3 style={{ ...DISPLAY, fontSize: 21.5, fontWeight: 600, color: TEXT, marginBottom: 8 }}>{s.title}</h3>
              <p style={{ color: MUTED, fontSize: 17.5, lineHeight: 1.65 }}>{s.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
    </>
  );
}

/* ── TRUSTED CONTACTS STORY ───────────────────────────────────── */
function ContactsStory({ onNavigate }: { onNavigate: (id: string) => void }) {
  const points = [
    "Legacy Contacts receive your vault exactly when the time comes",
    "Guardian Contacts step in for approvals and emergencies",
    "Every contact accepts or declines your invitation, and you're told either way",
    "Every contact verifies their identity with government-issued ID",
  ];
  return (
    <section id="trusted-contacts" className="relative py-16 sm:py-28 px-6">
      <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
        <div className="relative rounded-3xl overflow-hidden order-2 lg:order-1" style={{ aspectRatio: "4 / 3", border: "1px solid rgba(91,110,225,0.2)", boxShadow: "0 20px 60px rgba(0,0,0,0.4)" }}>
          <MediaBackdrop src="/media/story-contacts.mp4" tone="blue" overlay={0.35} showPlay />
        </div>
        <div className="order-1 lg:order-2">
          <Kicker className="fpd-seq" style={seq(0)}>Trusted Contacts</Kicker>
          <h2 className="fpd-seq" style={{ ...DISPLAY, fontSize: "clamp(2.5rem,5vw,3.8rem)", fontWeight: 700, color: TEXT, lineHeight: 1.15, margin: "18px 0 20px", letterSpacing: "-0.02em", ...seq(1) }}>
            The Right People,<br />
            <span style={{ color: "#6FAE8B" }}>At the Right Time</span>
          </h2>
          <p className="fpd-seq" style={{ color: SOFT, fontSize: 20.5, lineHeight: 1.85, marginBottom: 18, ...seq(2) }}>
            A vault is only as good as the people who can reach it. Final Pass Down lets you designate exactly who gets access, to what, and when — so nothing ever falls into the wrong hands or the wrong timing.
          </p>
          <p className="fpd-seq" style={{ color: SOFT, fontSize: 20.5, lineHeight: 1.85, marginBottom: 28, ...seq(3) }}>
            From the people who inherit your legacy to the ones who step in during an emergency, every relationship is defined, verified, and ready before you ever need it.
          </p>
          <div className="flex flex-col gap-3 mb-8">
            {points.map((p, i) => (
              <div key={p} className="fpd-seq flex items-start gap-3" style={seq(4 + i)}>
                <CheckCircle2 size={17} color="#FFFFFF" style={{ marginTop: 2, flexShrink: 0 }} />
                <span style={{ color: MUTED, fontSize: 19, lineHeight: 1.5 }}>{p}</span>
              </div>
            ))}
          </div>
          <GhostBtn onClick={() => onNavigate("features")} className="fpd-seq" style={seq(4 + points.length)}>See how contacts work <ChevronRight size={16} /></GhostBtn>
        </div>
      </div>
    </section>
  );
}

/* ── FEATURES (30+ categories with filter tabs) ───────────────── */
type Feat = { cat: string; icon: React.ReactNode; title: string; desc: string };
const FEATURES: Feat[] = [
  { cat: "legacy", icon: <FileText size={20} />, title: "Will & Testament", desc: "Store executed wills, living wills, and power of attorney documents." },
  { cat: "legacy", icon: <Heart size={20} />, title: "Final Wishes", desc: "Specify exactly what you want done with personal property and bequests." },
  { cat: "legacy", icon: <Users size={20} />, title: "Funeral Planning", desc: "Pre-plan your service: location, music, readings, obituary draft." },
  { cat: "legacy", icon: <Archive size={20} />, title: "Document Vault", desc: "AES-256 encrypted storage for every important document you own." },
  { cat: "legacy", icon: <Video size={20} />, title: "Video Messages", desc: "Record personal video messages delivered to loved ones after you pass." },
  { cat: "personal", icon: <Stethoscope size={20} />, title: "Emergency Info", desc: "Blood type, doctors, hospital preferences, DNR and organ donor status." },
  { cat: "personal", icon: <Bell size={20} />, title: "Allergies", desc: "Complete allergy registry with severity ratings and reaction details." },
  { cat: "personal", icon: <Shield size={20} />, title: "Medications", desc: "Active medications, dosages, prescribers, and refill schedules." },
  { cat: "personal", icon: <Car size={20} />, title: "Vehicles", desc: "Title, VIN, insurance, and transfer instructions for every vehicle." },
  { cat: "personal", icon: <Zap size={20} />, title: "Utilities", desc: "All utility account numbers, providers, and autopay status." },
  { cat: "personal", icon: <Lock size={20} />, title: "Digital Assets", desc: "Cryptocurrency, domain names, social accounts with access methods." },
  { cat: "personal", icon: <KeyRound size={20} />, title: "Firearms", desc: "Serial numbers, registration, safe location, and legal transfer plan." },
  { cat: "financial", icon: <Wallet size={20} />, title: "Insurance Policies", desc: "Life, home, auto, and umbrella policies with beneficiary details." },
  { cat: "financial", icon: <Globe size={20} />, title: "Real Estate", desc: "Property records, deeds, mortgage details, and rental income." },
  { cat: "financial", icon: <TrendingUp size={20} />, title: "Investment Portfolios", desc: "Brokerage accounts, holdings, and beneficiary designations." },
  { cat: "financial", icon: <DollarSign size={20} />, title: "Retirement Accounts", desc: "401(k), IRA, pension, and Social Security information." },
  { cat: "financial", icon: <FileText size={20} />, title: "Tax Records", desc: "Filed returns, preparer contact, and document locations." },
  { cat: "financial", icon: <Building2 size={20} />, title: "Business Accounts", desc: "Business entities, EIN, bank accounts, and succession plans." },
  { cat: "family", icon: <Camera size={20} />, title: "Memories", desc: "Photo and video memories with stories and tags for future generations." },
  { cat: "family", icon: <Heart size={20} />, title: "Kids Activities", desc: "School info, activities, allergies, and guardianship instructions." },
  { cat: "family", icon: <Star size={20} />, title: "Keepsakes", desc: "Sentimental items with their stories and intended recipients." },
  { cat: "family", icon: <Award size={20} />, title: "Awards & Achievements", desc: "Military service, professional recognition, and life accomplishments." },
  { cat: "family", icon: <PawPrint size={20} />, title: "Pet Care", desc: "Vet info, medications, diet, microchip, and emergency pet guardian." },
  { cat: "organize", icon: <Folder size={20} />, title: "Digital File Cabinet", desc: "Every document organized into folders you control, searchable and ready in seconds." },
  { cat: "organize", icon: <Folder size={20} />, title: "Personal Folders", desc: "Custom folders including a locked Secret Vault for ultra-sensitive items." },
  { cat: "organize", icon: <Bell size={20} />, title: "Reminders", desc: "Recurring reminders for document renewals, reviews, and key dates." },
  { cat: "organize", icon: <Calendar size={20} />, title: "Occasions", desc: "Birthdays, anniversaries, and holidays with personal notes." },
  { cat: "organize", icon: <Phone size={20} />, title: "Contacts Hub", desc: "All Legacy, Guardian, Emergency, and Pet Emergency contacts in one place." },
  { cat: "organize", icon: <HardDrive size={20} />, title: "Storage Metering", desc: "Real-time storage dashboard with overage alerts at 80%, 90%, 95%." },
  { cat: "organize", icon: <BarChart3 size={20} />, title: "Activity Log", desc: "Complete audit trail of all vault changes and contact access events." },
  { cat: "personal", icon: <KeyRound size={20} />, title: "Password Manager", desc: "Store and auto-fill your logins with an encrypted password vault built into your account." },
  { cat: "personal", icon: <BookOpen size={20} />, title: "Digital Diary", desc: "Journal your thoughts, milestones, and everyday moments in a private, encrypted diary." },
  { cat: "legacy", icon: <HardDrive size={20} />, title: "Legacy Vault", desc: "A dedicated vault for your most important legacy documents, always ready when it matters." },
];
/* curated flagship features — the rest live inside the app itself */
const HIGHLIGHT_TITLES = ["Document Vault", "Digital File Cabinet", "Video Messages", "Will & Testament", "Insurance Policies", "Investment Portfolios", "Digital Assets", "Memories", "Pet Care", "Password Manager", "Digital Diary", "Legacy Vault"];

function Features() {
  const highlighted = FEATURES.filter(f => HIGHLIGHT_TITLES.includes(f.title));
  return (
    <>
    <PageBanner poster="/media/features-bg.jpg" tone="warm" overlay={0.6}
      kicker="Platform features" title={<>Everything Your<br />Legacy Needs</>}
      sub="From legal documents to family memories, all in one secure encrypted vault." />
    <section id="features" className="relative py-16 sm:py-28 px-6">
      <div className="max-w-6xl mx-auto">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 fpd-stagger">
          {highlighted.map(f => (
            <div key={f.title} className="p-6 rounded-2xl glow-surface fpd-hover-lift" style={{ background: CARD, border: "1px solid rgba(91,110,225,0.16)" }}>
              <div className="flex items-center justify-center rounded-xl mb-4" style={{ width: 44, height: 44, background: "rgba(91,110,225,0.12)", color: "#FFFFFF" }}>{f.icon}</div>
              <div style={{ ...DISPLAY, fontSize: 18.5, fontWeight: 600, color: TEXT, marginBottom: 6 }}>{f.title}</div>
              <p style={{ color: MUTED, fontSize: 16, lineHeight: 1.65 }}>{f.desc}</p>
            </div>
          ))}
        </div>
        <div className="mt-14 max-w-3xl mx-auto text-center">
          <h3 style={{ ...DISPLAY, fontSize: 26, fontWeight: 700, color: TEXT, marginBottom: 16 }}>Keep everything important organized in one place:</h3>
          <p style={{ color: SOFT, fontSize: 18.5, lineHeight: 1.8, marginBottom: 18 }}>
            Scan documents directly from your phone, find information when you need it, and safely share selected folders with people you trust.
          </p>
          <p style={{ color: SOFT, fontSize: 18.5, lineHeight: 1.8, marginBottom: 18 }}>
            Whether you are moving into your first apartment, building a career, raising children, or managing a busy household, Final Pass Down helps you stay organized and prepared for everyday life.
          </p>
          <p style={{ color: SOFT, fontSize: 18.5, lineHeight: 1.8 }}>
            Final Pass Down isn't just about preparing for the end of life it's about being better prepared to live it.
          </p>
        </div>
      </div>
    </section>
    </>
  );
}

/* ── KIDS & PETS STORY ────────────────────────────────────────── */
function FamilyPetsStory({ onStart }: { onStart: () => void }) {
  const points = [
    "School info, activities, allergies, and guardianship instructions for your kids",
    "Vet records, medications, diet, and microchip details for every pet",
    "Emergency and Pet Emergency contacts who know exactly what to do",
    "Nothing about the ones who depend on you gets left to memory",
  ];
  return (
    <section id="family-pets" className="relative py-16 sm:py-28 px-6">
      <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
        <div>
          <Kicker className="fpd-seq" style={seq(0)}>Kids & Pet Care</Kicker>
          <h2 className="fpd-seq" style={{ ...DISPLAY, fontSize: "clamp(2.5rem,5vw,3.8rem)", fontWeight: 700, color: TEXT, lineHeight: 1.15, margin: "18px 0 20px", letterSpacing: "-0.02em", ...seq(1) }}>
            For the Ones Who<br />
            <span style={{ color: "#6FAE8B" }}>Rely on You Most</span>
          </h2>
          <p className="fpd-seq" style={{ color: SOFT, fontSize: 20.5, lineHeight: 1.85, marginBottom: 28, ...seq(2) }}>
            Kids and pets can't ask the right questions in an emergency — so the answers need to already be written down. Final Pass Down keeps every detail about your family, two-legged and four, organized and ready for whoever steps in.
          </p>
          <div className="flex flex-col gap-3 mb-8">
            {points.map((p, i) => (
              <div key={p} className="fpd-seq flex items-start gap-3" style={seq(3 + i)}>
                <CheckCircle2 size={17} color="#FFFFFF" style={{ marginTop: 2, flexShrink: 0 }} />
                <span style={{ color: MUTED, fontSize: 19, lineHeight: 1.5 }}>{p}</span>
              </div>
            ))}
          </div>
          <GhostBtn onClick={onStart} className="fpd-seq" style={seq(3 + points.length)}>Start your family vault <ChevronRight size={16} /></GhostBtn>
        </div>
        <div className="relative rounded-3xl overflow-hidden" style={{ aspectRatio: "4 / 3", border: "1px solid rgba(91,110,225,0.2)", boxShadow: "0 20px 60px rgba(0,0,0,0.4)" }}>
          <MediaBackdrop src="/media/story-pets.mp4" tone="warm" overlay={0.35} showPlay />
        </div>
      </div>
    </section>
  );
}

/* ── MEMORIES & MESSAGES STORY ────────────────────────────────── */
function MemoriesStory({ onStart }: { onStart: () => void }) {
  const points = [
    "Record video messages delivered exactly when you choose",
    "Preserve photos and stories with context for future generations",
    "Attach memories to the people, dates, or occasions they belong to",
    "Every memory stays private until you decide it's time to share",
  ];
  return (
    <section id="memories" className="relative py-16 sm:py-28 px-6">
      <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
        <div>
          <Kicker className="fpd-seq" style={seq(0)}>Memories & Messages</Kicker>
          <h2 className="fpd-seq" style={{ ...DISPLAY, fontSize: "clamp(2.5rem,5vw,3.8rem)", fontWeight: 700, color: TEXT, lineHeight: 1.15, margin: "18px 0 20px", letterSpacing: "-0.02em", ...seq(1) }}>
            Memories That<br />
            <span style={{ color: "#6FAE8B" }}>Speak For You</span>
          </h2>
          <p className="fpd-seq" style={{ color: SOFT, fontSize: 20.5, lineHeight: 1.85, marginBottom: 18, ...seq(2) }}>
            Photos fade and stories get lost. Final Pass Down keeps both — every picture, every keepsake, every video message — safe, organized, and ready to reach the people you love, in your own voice.
          </p>
          <p className="fpd-seq" style={{ color: SOFT, fontSize: 20.5, lineHeight: 1.85, marginBottom: 28, ...seq(3) }}>
            Whether it's a birthday message for a grandchild not yet born or the story behind a family heirloom, your words outlive the moment they were recorded.
          </p>
          <div className="flex flex-col gap-3 mb-8">
            {points.map((p, i) => (
              <div key={p} className="fpd-seq flex items-start gap-3" style={seq(4 + i)}>
                <CheckCircle2 size={17} color="#FFFFFF" style={{ marginTop: 2, flexShrink: 0 }} />
                <span style={{ color: MUTED, fontSize: 19, lineHeight: 1.5 }}>{p}</span>
              </div>
            ))}
          </div>
          <GhostBtn onClick={onStart} className="fpd-seq" style={seq(4 + points.length)}>Start preserving memories <ChevronRight size={16} /></GhostBtn>
        </div>
        <div className="relative rounded-3xl overflow-hidden" style={{ aspectRatio: "4 / 3", border: "1px solid rgba(91,110,225,0.2)", boxShadow: "0 20px 60px rgba(0,0,0,0.4)" }}>
          <MediaBackdrop src="/media/story-memories.mp4" tone="warm" overlay={0.35} showPlay />
        </div>
      </div>
    </section>
  );
}

/* ── SECURITY ─────────────────────────────────────────────────── */
const SEC_ITEMS = [
  { icon: <Lock size={22} />, title: "AES-256 Encryption", desc: "Military-grade encryption protects every file, message, and record in your vault." },
  { icon: <Eye size={22} />, title: "Private by Design", desc: "Every record is tied to your account by database rules. Your saved passwords are encrypted on your device, so we cannot read them." },
  { icon: <Shield size={22} />, title: "Government ID Verification", desc: "Every legacy contact must submit and pass identity verification before gaining access." },
  { icon: <KeyRound size={22} />, title: "Multi-Factor Authentication", desc: "Biometric + authenticator app + backup codes — your account is always protected." },
  { icon: <Globe size={22} />, title: "SOC 2 Type II Compliant", desc: "Annual third-party security audits validate our infrastructure and data practices." },
  { icon: <Zap size={22} />, title: "Breach Notification", desc: "Real-time alerts if any suspicious access is detected on your account." },
];
const SEC_BADGES = ["AES-256 at Rest", "TLS in Transit", "Two-Step Verification", "Private Signed Links", "On-Device Password Encryption"];

function Security() {
  return (
    <>
    <PageBanner poster="/media/security-bg.jpg" tone="deep" overlay={0.6}
      kicker="Enterprise-grade security" title={<>Your Data is<br />Fortress-Protected</>}
      sub="We built Final Pass Down with the same security standards used by banks and defense contractors." />
    <section id="security" className="relative py-16 sm:py-28 px-6" style={{ background: "linear-gradient(180deg,#070A12,#0A1020,#070A12)" }}>
      <div className="max-w-6xl mx-auto">
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5 mb-12 fpd-stagger">
          {SEC_ITEMS.map(item => (
            <div key={item.title} className="p-7 rounded-2xl glow-surface fpd-hover-lift" style={{ background: CARD, border: "1px solid rgba(91,110,225,0.16)" }}>
              <div className="flex items-center justify-center rounded-xl mb-5" style={{ width: 48, height: 48, background: "rgba(91,110,225,0.14)", color: "#FFFFFF", boxShadow: "0 0 20px rgba(91,110,225,0.15)" }}>{item.icon}</div>
              <h3 style={{ ...DISPLAY, fontSize: 20, fontWeight: 600, color: TEXT, marginBottom: 10 }}>{item.title}</h3>
              <p style={{ color: MUTED, fontSize: 17, lineHeight: 1.7 }}>{item.desc}</p>
            </div>
          ))}
        </div>
        <div className="p-8 rounded-2xl text-center" style={{ background: "rgba(91,110,225,0.06)", border: "1px solid rgba(91,110,225,0.2)" }}>
          <div style={{ ...MONO, color: "#6FAE8B", fontSize: 15, letterSpacing: "0.1em", marginBottom: 14 }}>SECURITY CERTIFICATION</div>
          {/* Phones: one left-aligned column, centred as a block, so a long
              badge doesn't wrap away from its icon. */}
          <div className="inline-flex flex-col items-start gap-3 text-left sm:flex sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-x-8 sm:gap-y-3">
            {SEC_BADGES.map(b => (
              <div key={b} className="flex items-center gap-2">
                <CheckCircle2 size={14} color="#FFFFFF" style={{ flexShrink: 0 }} />
                <span style={{ color: SOFT, fontSize: 16 }}>{b}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
    </>
  );
}

/* ── FAMILY STORY ─────────────────────────────────────────────── */
function FamilyStory({ onStart }: { onStart: () => void }) {
  const points = [
    "Funeral and final wishes recorded in your own words, ahead of time",
    "A personal video message delivered to your family exactly when they need it",
    "One less decision left to guesswork during the hardest days",
    "Your family grieves with guidance, not uncertainty",
  ];
  return (
    <section id="family-story" className="relative py-16 sm:py-28 px-6">
      <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
        <div className="relative rounded-3xl overflow-hidden order-2 lg:order-1" style={{ aspectRatio: "4 / 3", border: "1px solid rgba(91,110,225,0.2)", boxShadow: "0 20px 60px rgba(0,0,0,0.4)" }}>
          <MediaBackdrop src="/media/story-family.mp4" tone="deep" overlay={0.4} showPlay />
        </div>
        <div className="order-1 lg:order-2">
          <Kicker className="fpd-seq" style={seq(0)}>When You're Gone</Kicker>
          <h2 className="fpd-seq" style={{ ...DISPLAY, fontSize: "clamp(2.5rem,5vw,3.8rem)", fontWeight: 700, color: TEXT, lineHeight: 1.15, margin: "18px 0 20px", letterSpacing: "-0.02em", ...seq(1) }} data-i18n="family">
            What Happens to Your<br />
            <span style={{ color: "#6FAE8B" }}>Family When You're Gone?</span>
          </h2>
          <p className="fpd-seq" style={{ color: SOFT, fontSize: 20.5, lineHeight: 1.85, marginBottom: 18, ...seq(2) }}>
            Without a plan, the people you love are left to grieve while also guessing — what you would have wanted, what to say, what happens next. That uncertainty is a burden you can lift from them today.
          </p>
          <p className="fpd-seq" style={{ ...DISPLAY, color: TEXT, fontSize: 22, fontWeight: 600, lineHeight: 1.6, marginBottom: 28, ...seq(3) }}>
            What matters most: write or leave a message for your loved ones — so your voice is still there when you no longer can be.
          </p>
          <div className="flex flex-col gap-3 mb-8">
            {points.map((p, i) => (
              <div key={p} className="fpd-seq flex items-start gap-3" style={seq(4 + i)}>
                <CheckCircle2 size={17} color="#FFFFFF" style={{ marginTop: 2, flexShrink: 0 }} />
                <span style={{ color: MUTED, fontSize: 19, lineHeight: 1.5 }}>{p}</span>
              </div>
            ))}
          </div>
          <GhostBtn onClick={onStart} className="fpd-seq" style={seq(4 + points.length)}>Write your message today <ChevronRight size={16} /></GhostBtn>
        </div>
      </div>
    </section>
  );
}

/* ── PRICING (5 tiers + annual toggle) ────────────────────────── */
/* passDays: a plan paid once for that many days (Starter: $1.99 for 14 days, then
 * the customer chooses a paid plan); null for a monthly/yearly plan. */
type Plan = { id: string; name: string; price: number; priceAnnual: number; storage: string; contacts: number; color: string; popular: boolean; features: string[]; overage: number; passDays: number | null };

interface DBPlan { id: string; name: string; price_monthly: number; price_annual: number; storage_gb: number; max_contacts: number; overage_rate: number; pass_days?: number | null; }

/* Marketing copy (color, "most popular" flag) isn't admin-editable data — it stays here,
 * keyed by the same plan id as subscription_plans, and is merged with the live
 * pricing/storage/contacts/overage numbers fetched from /public/plans. The feature
 * bullets live in utils/planCatalog (PLAN_FEATURES), shared with the in-portal plan picker. */
const PLAN_META: Record<string, Pick<Plan, "color" | "popular" | "features">> = {
  starter: { color: "#D99A6B", popular: false, features: PLAN_FEATURES.starter },
  foundation: { color: "#6E90C9", popular: false, features: PLAN_FEATURES.foundation },
  family_archive: { color: "#A98CC7", popular: true, features: PLAN_FEATURES.family_archive },
  legacy_pro: { color: "#A98CC7", popular: false, features: PLAN_FEATURES.legacy_pro },
  legacy_vault: { color: "#ED8936", popular: false, features: PLAN_FEATURES.legacy_vault },
};

/* Same 5 plans, same numbers, kept as a fallback so the pricing page still
 * renders if the backend isn't reachable (no project connected yet, etc). */
const FALLBACK_PLANS: Plan[] = [
  { id: "starter", name: "Starter", price: 1.99, priceAnnual: 1.99, storage: "1 GB", contacts: 1, overage: 0, passDays: 14, ...PLAN_META.starter },
  { id: "foundation", name: "Foundation", price: 9.99, priceAnnual: 95.90, storage: "50 GB", contacts: 3, overage: 0.40, passDays: null, ...PLAN_META.foundation },
  { id: "family_archive", name: "Legacy Archive", price: 24.99, priceAnnual: 239.90, storage: "250 GB", contacts: -1, overage: 0.40, passDays: null, ...PLAN_META.family_archive },
  { id: "legacy_pro", name: "Legacy Pro", price: 49.99, priceAnnual: 479.90, storage: "500 GB", contacts: -1, overage: 0.40, passDays: null, ...PLAN_META.legacy_pro },
  { id: "legacy_vault", name: "Legacy Vault", price: 129.99, priceAnnual: 1247.90, storage: "1 TB", contacts: -1, overage: 0.40, passDays: null, ...PLAN_META.legacy_vault },
];

function formatStorage(gb: number): string {
  return gb >= 1024 ? `${(gb / 1024).toFixed(gb % 1024 === 0 ? 0 : 1)} TB` : `${gb} GB`;
}

function Pricing({ onStart }: { onStart: () => void }) {
  const [annual, setAnnual] = useState(false);
  // Disaster Recovery add-on prices (cents), from the catalog.
  const products = useProducts();
  const drMonth = products.dr_addon_month?.amountCents ?? 499;
  const drYear = products.dr_addon_year?.amountCents ?? 4788;

  const { data } = useAdminFetch(() => publicApi.get<{ plans: DBPlan[] }>("/plans"), []);
  // Only plans that are sold: there is no free plan (migration 059).
  const sold = (data?.plans ?? []).filter(p => Number(p.price_monthly) > 0);
  const PLANS: Plan[] = sold.length
    ? sold.map(p => ({
        id: p.id, name: p.name, price: Number(p.price_monthly), priceAnnual: Number(p.price_annual),
        storage: formatStorage(p.storage_gb), contacts: p.max_contacts, overage: Number(p.overage_rate), passDays: p.pass_days ?? null,
        ...(PLAN_META[p.id] ?? { color: "#6E90C9", popular: false, features: [] }),
      }))
    : FALLBACK_PLANS;
  // Starter: paid once for passDays (14), never renews.
  const starter = PLANS.find(p => p.passDays);
  const starterLine = starter ? `${starter.name} is a one-time $${starter.price.toFixed(2)} for ${starter.passDays} days and never renews.` : "";

  return (
    <>
    <PageBanner poster="/media/pricing-bg.jpg" tone="deep" overlay={0.6}
      kicker="Simple pricing" title={<>Invest in Your<br />Family's Future</>}
      sub={`${starter ? `Try ${starter.name} for ${starter.passDays} days for a one-time $${starter.price.toFixed(2)}, or pick` : "Pick"} a plan and pay by card, monthly or yearly. Every plan includes its storage; on monthly and yearly plans anything above it is billed per GB at the plan's overage rate (the peak each month), never more than the monthly limit you set.`} />
    <section id="pricing" className="relative py-16 sm:py-28 px-6">
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center justify-center gap-3 mb-12">
          <span style={{ color: MUTED, fontSize: 17.5 }}>Monthly</span>
          <button onClick={() => setAnnual(a => !a)} className="relative rounded-full transition-all" style={{ width: 48, height: 26, background: annual ? PRIMARY : "#0A1628", border: "1px solid rgba(91,110,225,0.3)", boxShadow: annual ? "0 0 20px rgba(91,110,225,0.4)" : "none" }}>
            <div className="absolute top-1 rounded-full transition-all" style={{ width: 18, height: 18, background: "#fff", left: annual ? 26 : 4 }} />
          </button>
          <span style={{ color: annual ? "#6FAE8B" : MUTED, fontSize: 17.5 }}>Annual <span style={{ color: "#D99A6B", fontSize: 15 }}>Save up to 20%</span></span>
        </div>
        {/* Plan cards: price, the rows that differ, then every feature the plan
            includes. 5 across on wide screens, 3 + 2 (centred) on laptops, 2 on
            tablets, 1 on phones. Every card has the same rows in the same order so
            prices, rows and buttons line up. */}
        <div className="grid grid-cols-1 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-5 gap-5 pt-3 fpd-stagger">
          {PLANS.map((plan, i) => {
            // Each card spans 2 of 4 (tablet) / 2 of 6 (laptop) columns; a short last row is
            // centred by pushing its first card over one column.
            const n = PLANS.length;
            const place = [
              "sm:col-span-2 xl:col-span-1 xl:col-start-auto",
              n % 2 === 1 && i === n - 1 ? "sm:col-start-2" : "",
              n % 3 === 2 && i === n - 2 ? "lg:col-start-2" : n % 3 === 1 && i === n - 1 ? "lg:col-start-3" : "lg:col-start-auto",
            ].join(" ");
            const contacts = plan.contacts === -1 ? "Unlimited" : String(plan.contacts);
            const priority = plan.features.includes("Priority Support");
            const rows: { label: string; value: string; accent?: boolean }[] = [
              { label: "Storage", value: plan.storage },
              { label: "Contacts", value: contacts },
              { label: "Overage", value: plan.overage > 0 ? `$${plan.overage.toFixed(2)}/GB` : `Stops at ${plan.storage}`, accent: plan.overage > 0 },
              { label: "Support", value: priority ? "Priority" : "Email" },
              ...(plan.passDays ? [{ label: "Length", value: `${plan.passDays} days`, accent: true }] : []),
            ];
            // Starter is paid once for 14 days: the same in Monthly and Annual.
            const pass = plan.passDays;
            const note = pass ? "Paid once · no renewal" : annual ? `Billed $${plan.priceAnnual.toFixed(2)}/yr` : "Billed monthly";
            return (
              <div key={plan.id}
                className={`relative rounded-2xl flex flex-col glow-surface fpd-hover-lift p-6 ${place}`}
                style={{ background: plan.popular ? "linear-gradient(180deg, rgba(126,107,216,0.10), rgba(16,23,40,0) 45%), #101728" : CARD, border: plan.popular ? `1.5px solid ${plan.color}` : "1px solid rgba(91,110,225,0.16)", boxShadow: plan.popular ? "0 0 40px rgba(91,110,225,0.25)" : "none", containerType: "inline-size" }}>
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded-full text-[11px] font-bold" style={{ background: `linear-gradient(135deg,${PRIMARY},${ACCENT})`, color: "#fff", ...MONO, whiteSpace: "nowrap", letterSpacing: "0.08em" }}>MOST POPULAR</div>
                )}
                <div className="truncate" style={{ ...MONO, color: plan.color, fontSize: 13, letterSpacing: "0.12em" }}>{plan.name.toUpperCase()}</div>

                <div className="flex items-baseline gap-1 mt-4 whitespace-nowrap">
                  <span style={{ ...DISPLAY, fontSize: "clamp(30px, 18cqi, 44px)", lineHeight: 1, fontWeight: 800, color: TEXT, letterSpacing: "-0.02em" }}>
                    {`$${pass ? plan.price.toFixed(2) : annual ? (plan.priceAnnual / 12).toFixed(2) : plan.price}`}
                  </span>
                  <span style={{ color: MUTED, fontSize: 15 }}>{pass ? `/${pass} days` : "/mo"}</span>
                </div>
                <div className="mt-2 truncate" style={{ color: pass ? plan.color : MUTED, fontSize: 13.5 }}>{note}</div>

                <dl className="mt-5" style={{ borderTop: "1px solid rgba(91,110,225,0.14)" }}>
                  {rows.map(r => (
                    <div key={r.label} className="flex items-center justify-between gap-3 py-2.5" style={{ borderBottom: "1px solid rgba(91,110,225,0.08)" }}>
                      <dt style={{ color: MUTED, fontSize: 14 }}>{r.label}</dt>
                      <dd className="text-right" data-i18n={r.label === "Contacts" ? "contacts" : undefined} style={{ color: r.accent ? plan.color : TEXT, fontSize: 14.5, fontWeight: 600, margin: 0 }}>{r.value}</dd>
                    </div>
                  ))}
                </dl>

                {pass && (
                  <p className="mt-3" style={{ color: SOFT, fontSize: 13.5, lineHeight: 1.5 }}>
                    After {pass} days, choose a plan to keep using your vault. One Starter per account.
                  </p>
                )}

                <div className="mt-4 mb-6 flex-1">
                  <div style={{ ...MONO, color: MUTED, fontSize: 11.5, letterSpacing: "0.1em", marginBottom: 10 }}>INCLUDES</div>
                  <ul className="flex flex-col gap-2">
                    {plan.features.map(f => (
                      <li key={f} className="flex items-start gap-2">
                        <CheckCircle2 size={14} color={plan.color} style={{ marginTop: 3, flexShrink: 0 }} />
                        <span style={{ color: SOFT, fontSize: 14, lineHeight: 1.45 }}>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button onClick={onStart} className="w-full py-3 rounded-xl font-semibold text-sm fpd-btn-lift"
                  style={plan.popular ? { background: `linear-gradient(135deg,${PRIMARY},${ACCENT})`, color: "#fff", boxShadow: "0 8px 24px rgba(91,110,225,0.4)" } : { background: "rgba(91,110,225,0.08)", color: "#6FAE8B", border: "1px solid rgba(91,110,225,0.25)" }}>
                  {pass ? `Start ${pass}-day Starter` : "Get Started"}
                </button>
              </div>
            );
          })}
        </div>

        <p className="text-center mt-8" style={{ color: MUTED, fontSize: 16 }}>All plans billed in USD. No contracts. Cancel anytime. Overage auto-billed at end of cycle. {starterLine}</p>

        {/* Optional add-on — Disaster Recovery Protection */}
        <div className="mt-14 rounded-2xl glow-surface p-6 sm:px-[34px] sm:py-8" style={{ background: CARD, border: "1.5px solid rgba(217,154,107,0.35)" }}>
          {/* Phones: icon above the text. Beside it, the text was squeezed
              into a ~190px column. */}
          <div className="flex flex-col sm:flex-row items-start gap-4">
            <div className="flex items-center justify-center rounded-xl flex-shrink-0" style={{ width: 48, height: 48, background: "rgba(217,154,107,0.14)", color: "#D99A6B" }}>
              <ShieldAlert size={22} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ ...MONO, color: "#D99A6B", fontSize: 13, letterSpacing: "0.1em", marginBottom: 6 }}>OPTIONAL ADD-ON · NOT INCLUDED IN ANY PLAN</div>
              <div style={{ ...DISPLAY, fontSize: 24, fontWeight: 700, color: TEXT, marginBottom: 10 }}>Disaster Recovery Protection</div>
              <p style={{ color: SOFT, fontSize: 16, lineHeight: 1.7, marginBottom: 14 }}>
                When a natural disaster strikes—whether you are facing an impending wildfire, hurricane, flood, earthquake, tornado, or severe winter storm—swift preparation is everything. In the event of an active or imminent catastrophe, your Master Admin can initiate a secure 48-hour emergency bypass window, granting you instant bulk-download access to safeguard your entire vault before infrastructure fails.
              </p>
              <p style={{ color: SOFT, fontSize: 16, lineHeight: 1.7 }}>
                If disaster recovery efforts require your full attention and you run out of time, you can easily call in to request additional time to finish downloading your documentation.
              </p>
            </div>
          </div>

          <div style={{ ...MONO, color: MUTED, fontSize: 13, letterSpacing: "0.1em", margin: "28px 0 14px" }}>CORE PROTECTION FEATURES</div>
          <div className="grid sm:grid-cols-2 gap-4 mb-8 fpd-stagger">
            {[
              { label: "Extended Window", desc: "A dedicated 48-hour access window to retrieve and secure your vital digital assets, with the flexibility to call in for additional time if disaster response demands your full attention." },
              { label: "High-Capacity Export", desc: "Support for massive archives with up to 100 GB bulk export capability." },
              { label: "Military-Grade Security", desc: "Delivered via an AES-256 encrypted link to protect your data in transit." },
              { label: "Rapid Generation", desc: "A short-lived, 15-minute secure download link generation cycle to block unauthorized interception." },
              { label: "Strict Authorization", desc: "Requires mandatory Admin MFA activation before the crisis bypass can be triggered." },
              { label: "Complete Transparency", desc: "Generates a full audit trail to log every action taken during the emergency procedure." },
            ].map(f => (
              <div key={f.label} className="flex items-start gap-2">
                <CheckCircle2 size={13} color="#D99A6B" style={{ marginTop: 4, flexShrink: 0 }} />
                <p style={{ margin: 0 }}>
                  <span style={{ color: TEXT, fontWeight: 600, fontSize: 15 }}>{f.label}:</span>{" "}
                  <span style={{ color: SOFT, fontSize: 15, lineHeight: 1.6 }}>{f.desc}</span>
                </p>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-6" style={{ borderTop: "1px solid rgba(217,154,107,0.2)" }}>
            <div className="flex items-baseline flex-wrap gap-x-3 gap-y-1">
              <span style={{ ...DISPLAY, fontSize: 36, fontWeight: 800, color: TEXT }}>${annual ? (drYear / 1200).toFixed(2) : (drMonth / 100).toFixed(2)}</span>
              <span style={{ color: MUTED, fontSize: 16 }}>/mo</span>
              <span style={{ color: annual ? "#6FAE8B" : MUTED, fontSize: 14 }}>{annual ? `Billed $${(drYear / 100).toFixed(2)}/yr` : "Billed monthly · or yearly for less"}</span>
            </div>
            <button onClick={onStart} className="py-3 px-6 rounded-xl font-semibold text-sm fpd-btn-lift flex-shrink-0" style={{ background: "rgba(217,154,107,0.12)", color: "#D99A6B", border: "1px solid rgba(217,154,107,0.35)" }}>
              Add to Your Plan
            </button>
          </div>
        </div>
      </div>
    </section>
    </>
  );
}

/* ── AFFILIATES ───────────────────────────────────────────────── */
function Affiliates({ onStart }: { onStart: () => void }) {
  // The worked example uses the live Legacy Archive price.
  const { data: planData } = useAdminFetch(() => publicApi.get<{ plans: DBPlan[] }>("/plans"), []);
  const exampleRate = Number(planData?.plans?.find(p => p.id === "family_archive")?.price_monthly ?? 24.99);
  const tiers = [
    { tier: "Tier 1", range: "Up to 24 active referrals", rate: "10%", note: "12-month cap per referral" },
    { tier: "Tier 2", range: "25–74 active referrals", rate: "15%", note: "12-month cap per referral" },
    { tier: "Tier 3", range: "75+ active referrals", rate: "20%", note: "12-month cap per referral" },
  ];
  const benefits: [string, string][] = [
    ["Commission tracked for you", "Every payment a referral makes adds to your balance on your dashboard"],
    ["12-month earning window", "Each referral earns you commission for their full first 12 months"],
    ["Automatic tier upgrades", "Hit 25+ referrals and your rate jumps automatically"],
    ["No cap on referrals", "Refer as many people as you want — more referrals, more income"],
  ];
  return (
    <>
    <PageBanner poster="/media/affiliates-bg.jpg" tone="warm" overlay={0.6}
      kicker="Affiliate Program" title={<>Share It.<br />Everyone Wins.</>}
      sub="Earn a recurring commission every time someone you refer builds their vault with Final Pass Down." />
    <SiteAdBanner placement="site-affiliates" />
    <section id="affiliates" className="relative py-16 sm:py-28 px-6" style={{ background: "linear-gradient(180deg,#070A12,#0A1020,#070A12)" }}>
      <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-14 items-center">
        <div>
          <Kicker className="fpd-seq" style={seq(0)}>Affiliate Program</Kicker>
          <h2 className="fpd-seq" style={{ ...DISPLAY, fontSize: "clamp(2.5rem,5vw,3.8rem)", fontWeight: 700, color: TEXT, lineHeight: 1.15, margin: "18px 0 20px", letterSpacing: "-0.02em", ...seq(1) }}>
            Earn Up to <span style={{ color: "#6FAE8B" }}>20%</span><br />Referring Friends
          </h2>
          <p className="fpd-seq" style={{ color: SOFT, fontSize: 20, lineHeight: 1.85, marginBottom: 28, ...seq(2) }}>
            Share your unique affiliate link. Every time someone signs up through your link and stays subscribed, you earn a commission on what they pay for 12 months. It's tracked for you, with no invoices to send.
          </p>
          <div className="flex flex-col gap-3 mb-8">
            {benefits.map(([bold, rest], i) => (
              <div key={bold} className="fpd-seq flex items-start gap-3" style={seq(3 + i)}>
                <CheckCircle2 size={15} color="#FFFFFF" style={{ marginTop: 3, flexShrink: 0 }} />
                <span style={{ color: SOFT, fontSize: 17.5 }}><strong style={{ color: TEXT }}>{bold}</strong> — {rest}</span>
              </div>
            ))}
          </div>
          <PrimaryBtn onClick={onStart} className="fpd-seq" style={seq(3 + benefits.length)}>Join Affiliate Program <ArrowRight size={16} /></PrimaryBtn>
        </div>
        <div className="flex flex-col gap-4 fpd-stagger">
          {tiers.map(t => (
            <div key={t.tier} className="p-6 rounded-2xl glow-surface" style={{ background: CARD, border: "1px solid rgba(91,110,225,0.18)" }}>
              <div className="flex items-center justify-between">
                <div>
                  <div style={{ ...MONO, color: "#6FAE8B", fontSize: 14, letterSpacing: "0.1em", marginBottom: 4 }}>{t.tier.toUpperCase()}</div>
                  <div style={{ color: TEXT, fontSize: 19, fontWeight: 500 }}>{t.range}</div>
                  <div style={{ color: MUTED, fontSize: 15, marginTop: 2 }}>{t.note}</div>
                </div>
                <div style={{ ...DISPLAY, fontSize: 52.5, fontWeight: 800, color: "#6FAE8B" }}>{t.rate}</div>
              </div>
            </div>
          ))}
          <div className="p-5 rounded-2xl text-center" style={{ background: "rgba(91,110,225,0.06)", border: "1px solid rgba(91,110,225,0.2)" }}>
            <div style={{ color: MUTED, fontSize: 16 }}>Example: 30 referrals on Legacy Archive (${exampleRate.toFixed(2)}/mo) =</div>
            <div style={{ ...DISPLAY, fontSize: 35.5, fontWeight: 800, color: "#6FAE8B", marginTop: 4 }}>${(30 * exampleRate * 0.15).toFixed(2)} / month</div>
            <div style={{ color: MUTED, fontSize: 15, marginTop: 2 }}>at Tier 2 (15%) for 12 months</div>
          </div>
        </div>
      </div>
    </section>
    </>
  );
}

/* ── PARTNERSHIPS ─────────────────────────────────────────────── */
function Partnerships({ onStart }: { onStart: () => void }) {
  const tiers = [
    { tier: "Tier 1", range: "0–50 referred accounts", rate: "10%" },
    { tier: "Tier 2", range: "51–100 referred accounts", rate: "15%" },
    { tier: "Tier 3", range: "101+ referred accounts", rate: "20%" },
  ];
  const partners = [
    { icon: <Scale size={18} />, label: "Estate Attorneys", desc: "Offer clients a comprehensive digital legacy tool as part of your practice." },
    { icon: <Wallet size={18} />, label: "Financial Advisors", desc: "Help clients protect and organize the assets you manage for them." },
    { icon: <Building2 size={18} />, label: "Senior Living Centers", desc: "Provide residents and families peace of mind as part of your care offering." },
    { icon: <Landmark size={18} />, label: "Banks & Credit Unions", desc: "Add digital legacy planning to your financial wellness product suite." },
    { icon: <Stethoscope size={18} />, label: "Healthcare Providers", desc: "Support advance directives and end-of-life planning for your patients." },
    { icon: <Heart size={18} />, label: "Funeral Homes", desc: "Offer pre-planning services and connect families to organized digital records." },
  ];
  return (
    <>
    <PageBanner poster="/media/partners-bg.jpg" tone="blue" overlay={0.6}
      kicker="Strategic partnerships" title={<span data-i18n="commissions">Recurring <span style={{ color: "#6FAE8B" }}>Lifetime</span> Commissions</span>}
      sub="Built for professionals who serve clients going through major life transitions. Refer once, earn forever." />
    <SiteAdBanner placement="site-partners" />
    <section id="partners" className="relative py-16 sm:py-28 px-6">
      <div className="max-w-6xl mx-auto">
        <div className="grid md:grid-cols-3 gap-5 mb-12 fpd-stagger">
          {tiers.map(t => (
            <div key={t.tier} className="p-7 rounded-2xl text-center glow-surface fpd-hover-lift" style={{ background: CARD, border: "1px solid rgba(91,110,225,0.18)" }}>
              <div style={{ ...DISPLAY, fontSize: 65, fontWeight: 800, color: "#6FAE8B", lineHeight: 1 }}>{t.rate}</div>
              <div style={{ ...MONO, color: "#6E90C9", fontSize: 14, letterSpacing: "0.1em", margin: "8px 0 4px" }}>{t.tier.toUpperCase()}</div>
              <div style={{ color: MUTED, fontSize: 16 }}>{t.range}</div>
              <div className="mt-3 flex items-center justify-center gap-1" style={{ color: "#D99A6B", fontSize: 15 }}>
                <CheckCircle2 size={12} /> Recurring · Lifetime · No cap
              </div>
            </div>
          ))}
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-12 fpd-stagger">
          {partners.map(p => (
            <div key={p.label} className="flex items-start gap-4 p-5 rounded-2xl glow-surface" style={{ background: CARD, border: "1px solid rgba(91,110,225,0.16)" }}>
              <div className="flex items-center justify-center rounded-xl flex-shrink-0" style={{ width: 40, height: 40, background: "rgba(91,110,225,0.12)", color: "#FFFFFF" }}>{p.icon}</div>
              <div>
                <div style={{ color: TEXT, fontSize: 17.5, fontWeight: 600, marginBottom: 4 }}>{p.label}</div>
                <div style={{ color: MUTED, fontSize: 15, lineHeight: 1.7 }}>{p.desc}</div>
              </div>
            </div>
          ))}
        </div>
        <div className="text-center">
          <PrimaryBtn onClick={onStart} large>Apply for Partnership <ArrowRight size={18} /></PrimaryBtn>
        </div>
      </div>
    </section>
    </>
  );
}

/* ── WHITE GLOVE CONCIERGE ────────────────────────────────────── */
function WhiteGlove({ onStart }: { onStart: () => void }) {
  // Setup fee and session block from the billing catalog (what checkout charges).
  const products = useProducts();
  const wgSetup = (products.wg_setup?.amountCents ?? 9900) / 100;
  const wgBlock = (products.wg_session_block?.amountCents ?? 2500) / 100;
  const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
  const vBorder = "rgba(126,107,216,0.25)";
  const steps = [
    { icon: <Phone size={20} />, num: "01", title: "We Call You", desc: "A dedicated Final Pass Down specialist calls you personally. No forms to fill out online. Just a phone call." },
    { icon: <FileText size={20} />, num: "02", title: "We Handle Everything", desc: "Your specialist uploads every document, sets up your legacy contacts, and records your final wishes — exactly as you describe them." },
    { icon: <Users size={20} />, num: "03", title: "We Verify Together", desc: "We walk through the completed vault with you over the phone, confirm every detail is exactly right, and make any adjustments." },
    { icon: <CheckCircle2 size={20} />, num: "04", title: "You're Protected", desc: "Your family is protected. Your legacy is organized. You didn't have to touch a single keyboard." },
  ];
  const included = [
    "Dedicated personal specialist assigned to you",
    "One-on-one phone or video sessions, billed per 30 minutes (most people need 2–4)",
    "All documents uploaded on your behalf",
    "Legacy contacts set up and verified for you",
    "Final wishes recorded exactly as you describe",
    "30-day follow-up call after completion",
    "Priority phone and email support — always a real person",
    "No tech skills required — ever",
  ];
  const perfectFor = [
    "Seniors and older adults",
    "Anyone recovering from illness",
    "People with very limited tech experience",
    "Family members setting up on behalf of a loved one",
    "Those with an urgent timeline (medical procedure, travel)",
  ];
  const trust = [
    { icon: <Shield size={18} />, title: "Your Privacy Is Sacred", desc: "Your information is encrypted and your specialist's access ends the moment your setup is complete." },
    { icon: <Star size={18} />, title: "Real Humans, Always", desc: "No chatbots. No automated systems. Every session is with a named, trained Final Pass Down specialist." },
    { icon: <Heart size={18} />, title: "At Your Pace, Always", desc: "Sessions happen when you're ready. Most clients finish in 2–3 calls over 1–2 weeks. We never rush." },
  ];
  return (
    <>
    <PageBanner poster="/media/white-glove-bg.jpg" tone="deep" overlay={0.6} kickerTone="violet"
      kicker="White Glove Concierge Service"
      title={<>Not Comfortable With Technology?<br /><span style={{ color: "#A98CC7" }}>We Do Everything For You.</span></>}
      sub="Final Pass Down's White Glove Concierge Service is for people who want their legacy protected but don't want to deal with apps, uploads, or anything technical. A real person calls you, listens to you, and handles everything — start to finish — over the phone." />
    <section id="white-glove" className="relative py-16 sm:py-28 px-6" style={{ background: "linear-gradient(180deg,#070A12,#0B0818,#070A12)" }}>
      <div className="max-w-6xl mx-auto">
        {/* 4 steps */}
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5 mb-16 fpd-stagger">
          {steps.map(s => (
            <div key={s.num} className="relative p-6 rounded-2xl" style={{ background: "rgba(126,107,216,0.05)", border: `1px solid ${vBorder}`, borderTop: `3px solid rgba(126,107,216,0.5)` }}>
              <div style={{ ...DISPLAY, color: "rgba(185,140,166,0.28)", fontSize: 65, fontWeight: 800, lineHeight: 1, marginBottom: 12 }}>{s.num}</div>
              <div style={{ color: "#FFFFFF", marginBottom: 10 }}>{s.icon}</div>
              <div style={{ ...DISPLAY, fontSize: 20, fontWeight: 600, color: TEXT, marginBottom: 8 }}>{s.title}</div>
              <div style={{ color: MUTED, fontSize: 16, lineHeight: 1.75 }}>{s.desc}</div>
            </div>
          ))}
        </div>

        {/* Pricing — two cards */}
        <div className="grid md:grid-cols-2 gap-5 mb-14 fpd-stagger">
          <div className="rounded-3xl p-8 text-center" style={{ background: "linear-gradient(135deg,#0A0820,#150E30)", border: `2px solid rgba(126,107,216,0.4)`, boxShadow: "0 0 48px rgba(126,107,216,0.15)" }}>
            <div style={{ color: "#A98CC7", fontSize: 14, ...MONO, letterSpacing: "0.14em", marginBottom: 12 }}>ONE-TIME SETUP FEE</div>
            <div style={{ ...DISPLAY, fontSize: 90, fontWeight: 800, color: TEXT, lineHeight: 1, marginBottom: 6 }}>{usd(wgSetup)}</div>
            <div style={{ color: MUTED, fontSize: 16, marginBottom: 20 }}>Paid once · Gets you started with your dedicated specialist</div>
            <div className="flex flex-col gap-2 text-left">
              {["Specialist assigned to your account", "Intake call to understand your needs", "Secure document upload link sent to you", "Full onboarding plan created"].map(f => (
                <div key={f} className="flex items-start gap-2">
                  <CheckCircle2 size={12} color="#FFFFFF" style={{ marginTop: 6, flexShrink: 0 }} />
                  <span style={{ color: SOFT, fontSize: 16 }}>{f}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-3xl p-8 text-center" style={{ background: "rgba(126,107,216,0.06)", border: `2px solid ${vBorder}` }}>
            <div style={{ color: "#A98CC7", fontSize: 14, ...MONO, letterSpacing: "0.14em", marginBottom: 12 }}>SESSION RATE</div>
            <div style={{ ...DISPLAY, fontSize: 90, fontWeight: 800, color: TEXT, lineHeight: 1, marginBottom: 6 }}>{usd(wgBlock)}</div>
            <div style={{ color: MUTED, fontSize: 16, marginBottom: 20 }}>per started 30-minute block</div>
            <div className="flex flex-col gap-2 text-left mb-6">
              {["Phone or video session with your specialist", "Specialist uploads documents during the call", "Session notes + progress tracking", "No minimum session requirement"].map(f => (
                <div key={f} className="flex items-start gap-2">
                  <CheckCircle2 size={12} color="#FFFFFF" style={{ marginTop: 6, flexShrink: 0 }} />
                  <span style={{ color: SOFT, fontSize: 16 }}>{f}</span>
                </div>
              ))}
            </div>
            <div className="px-4 py-3 rounded-2xl" style={{ background: "rgba(126,107,216,0.1)", border: `1px solid ${vBorder}` }}>
              <div style={{ color: "#A98CC7", fontSize: 15, fontWeight: 600 }}>Typical Total: {usd(wgSetup + wgBlock * 4)}–{usd(wgSetup + wgBlock * 6)}</div>
              <div style={{ color: MUTED, fontSize: 14 }}>{usd(wgSetup)} setup + 2–3 hours of sessions</div>
            </div>
          </div>
        </div>

        {/* Included + CTA */}
        <div className="grid md:grid-cols-2 gap-10 items-center mb-16">
          <div>
            <div style={{ color: "#A98CC7", fontSize: 14, ...MONO, letterSpacing: "0.14em", marginBottom: 16 }}>EVERYTHING INCLUDED</div>
            <ul className="flex flex-col gap-3 fpd-stagger">
              {included.map(item => (
                <li key={item} className="flex items-start gap-3">
                  <CheckCircle2 size={14} color="#FFFFFF" style={{ marginTop: 2, flexShrink: 0 }} />
                  <span style={{ color: SOFT, fontSize: 17.5, lineHeight: 1.6 }}>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-3xl overflow-hidden" style={{ background: "rgba(126,107,216,0.08)", border: `2px solid ${vBorder}`, boxShadow: "0 0 60px rgba(126,107,216,0.1)" }}>
            {/* No photo here, so on phones the 200px band read as an empty box. */}
            <div className="h-24 sm:h-[200px]" style={{ position: "relative" }}>
              <MediaBackdrop tone="deep" overlay={0.5} />
              <div style={{ position: "absolute", bottom: 16, left: 20 }}>
                <div style={{ ...DISPLAY, color: "#A98CC7", fontSize: 17.5, fontWeight: 700 }}>Your Personal Specialist</div>
                <div style={{ ...MONO, color: MUTED, fontSize: 14 }}>Calls you within 1 business day</div>
              </div>
            </div>
            <div className="p-6 sm:p-8 text-center">
              <div style={{ ...DISPLAY, fontSize: 30, fontWeight: 700, color: TEXT, marginBottom: 8 }}>Perfect For</div>
              <div className="flex flex-col gap-2 mb-8 fpd-stagger">
                {perfectFor.map(p => (<div key={p} style={{ color: SOFT, fontSize: 16 }}>· {p}</div>))}
              </div>
              <div style={{ ...DISPLAY, color: "#A98CC7", fontSize: 32.5, fontWeight: 700, marginBottom: 4 }}>Sign Up, Then We Call You.</div>
              <div style={{ color: MUTED, fontSize: 16, marginBottom: 20 }}>Create your account and choose White Glove. Once the setup fee is paid, a specialist calls within 1 business day.</div>
              <div className="flex justify-center gap-4 mb-5">
                <div className="px-4 py-2 rounded-xl" style={{ background: "rgba(126,107,216,0.12)", border: `1px solid ${vBorder}` }}>
                  <div style={{ ...DISPLAY, color: TEXT, fontSize: 22.5, fontWeight: 700 }}>{usd(wgSetup)}</div>
                  <div style={{ color: MUTED, fontSize: 12.5, ...MONO }}>SETUP FEE</div>
                </div>
                <div style={{ color: FAINT, fontSize: 25, display: "flex", alignItems: "center" }}>+</div>
                <div className="px-4 py-2 rounded-xl" style={{ background: "rgba(126,107,216,0.12)", border: `1px solid ${vBorder}` }}>
                  <div style={{ ...DISPLAY, color: TEXT, fontSize: 22.5, fontWeight: 700 }}>{usd(wgBlock)}</div>
                  <div style={{ color: MUTED, fontSize: 12.5, ...MONO }}>PER 30 MIN</div>
                </div>
              </div>
              <button onClick={onStart} className="w-full flex items-center justify-center gap-2 px-3 py-4 rounded-2xl font-bold text-[15px] sm:text-base fpd-btn-lift" style={{ background: `linear-gradient(135deg,${VIOLET},${VIOLET_SOFT})`, color: "#0A0820", boxShadow: "0 0 32px rgba(126,107,216,0.4)" }}>
                <Phone size={18} style={{ flexShrink: 0 }} /> <span style={{ textWrap: "balance" } as React.CSSProperties}>Get Started with White Glove</span>
              </button>
              <div style={{ color: FAINT, fontSize: 14, marginTop: 12 }}>No obligation · Available {CONTACT_HOURS}</div>
            </div>
          </div>
        </div>

        {/* trust strip */}
        <div className="grid md:grid-cols-3 gap-4 fpd-stagger">
          {trust.map(t => (
            <div key={t.title} className="p-5 rounded-2xl text-center" style={{ background: "rgba(126,107,216,0.04)", border: "1px solid rgba(126,107,216,0.12)" }}>
              <div style={{ color: "#FFFFFF", margin: "0 auto 10px", display: "flex", justifyContent: "center" }}>{t.icon}</div>
              <div style={{ ...DISPLAY, fontSize: 17.5, fontWeight: 600, color: TEXT, marginBottom: 4 }}>{t.title}</div>
              <div style={{ color: MUTED, fontSize: 15, lineHeight: 1.7 }}>{t.desc}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
    </>
  );
}

/* ── WHITE LABEL ──────────────────────────────────────────────── */
function getMonthlyPrice(p: WLPackage): number {
  const b = p.billing;
  if (b.type === "flat_monthly") return b.flatMonthly;
  return (b as any).minMonthly ?? 0;
}

function WhiteLabel({ onApply }: { onApply?: (tier: string) => void }) {
  const { packages } = useWLPackages();
  const active = packages.filter(p => p.active);
  const perks = [
    { icon: <Globe size={18} />, title: "Custom Domain", desc: "Your own domain — clients never see FPD branding" },
    { icon: <Layers size={18} />, title: "Full Branding", desc: "Logo, colors, fonts, email templates — all yours" },
    { icon: <Award size={18} />, title: "HIPAA + SOC 2", desc: "Legacy Vault compliance baked in at no extra cost" },
    { icon: <Zap size={18} />, title: "Stripe + More", desc: "Stripe, PayPal, Square or bring your own processor" },
  ];
  return (
    <>
    <PageBanner poster="/media/white-label-bg.jpg" tone="blue" overlay={0.6}
      kicker="White label solutions" title={<>Launch Your Own<br />Legacy Platform</>}
      sub="License the full Final Pass Down platform under your brand. Pricing updates live when admin adjusts packages." />
    <section id="white-label" className="relative py-16 sm:py-28 px-6" style={{ background: "linear-gradient(180deg,#070A12,#0A1020,#070A12)" }}>
      <div className="max-w-6xl mx-auto">
        {active.length > 0 && (
          /* grid-cols-1 (minmax(0,1fr)) + min-w-0: without them the one-line
             onboarding URL set the column's minimum width and pushed every
             card ~80px past a phone screen. */
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-16 fpd-stagger">
            {active.map(p => {
              const monthly = getMonthlyPrice(p);
              return (
                <div key={p.id} className="rounded-2xl p-6 sm:p-7 relative flex flex-col min-w-0 glow-surface fpd-hover-lift"
                  style={{ background: CARD, border: `1px solid ${p.badge ? p.color : "rgba(91,110,225,0.16)"}`, boxShadow: p.badge ? `0 0 40px ${p.color}30` : "none" }}>
                  {p.badge && (
                    <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-4 py-1 rounded-full text-xs font-bold" style={{ background: p.color, color: "#04080F", ...MONO, whiteSpace: "nowrap" }}>{p.badge}</div>
                  )}
                  <div style={{ color: p.color, fontSize: 12.5, ...MONO, letterSpacing: "0.14em", fontWeight: 700, marginBottom: 6 }}>{p.tier}</div>
                  <div style={{ ...DISPLAY, fontSize: 27.5, fontWeight: 700, color: TEXT, marginBottom: 4 }}>{p.name}</div>
                  <div style={{ color: SOFT, fontSize: 17.5, marginBottom: 16 }}>{p.userLimitLabel}</div>
                  <div className="mb-1">
                    <span style={{ ...DISPLAY, fontSize: 50.5, fontWeight: 800, color: p.color, lineHeight: 1 }}>${monthly.toLocaleString()}</span>
                    <span style={{ color: MUTED, fontSize: 16 }}>/mo</span>
                  </div>
                  <div style={{ color: FAINT, fontSize: 15, marginBottom: 16 }}>+ ${p.billing.setupFee.toLocaleString()} one-time setup fee</div>
                  {/* The link wraps rather than being cut off with "…" (on a
                      phone the tier at the end was hidden). */}
                  <div className="flex items-start gap-2 px-3 py-2 rounded-xl mb-5" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}>
                    <Globe size={10} color={FAINT} style={{ marginTop: 5, flexShrink: 0 }} />
                    <span style={{ color: FAINT, fontSize: 12.5, ...MONO, flex: 1, overflowWrap: "anywhere" }} className="min-w-0">{p.onboardingLink}</span>
                  </div>
                  <ul className="flex flex-col gap-2 flex-1 mb-6">
                    {p.features.map(f => (
                      <li key={f} className="flex items-start gap-2">
                        <CheckCircle2 size={11} color={p.color} style={{ marginTop: 2, flexShrink: 0 }} />
                        <span style={{ color: SOFT, fontSize: 15, lineHeight: 1.5 }}>{f}</span>
                      </li>
                    ))}
                  </ul>
                  <button onClick={() => onApply?.(p.id)} className="w-full py-3 rounded-xl font-bold text-sm fpd-btn-lift"
                    style={{ background: p.badge ? `linear-gradient(135deg,${p.color},${p.color}BB)` : "transparent", color: p.badge ? "#fff" : p.color, border: `1px solid ${p.color}60`, boxShadow: p.badge ? `0 0 24px ${p.color}40` : "none" }}>
                    Apply for {p.name}{" "}→
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 fpd-stagger">
          {perks.map(f => (
            <div key={f.title} className="flex gap-3 p-5 rounded-2xl glow-surface" style={{ background: CARD, border: "1px solid rgba(91,110,225,0.16)" }}>
              <div style={{ color: "#FFFFFF", flexShrink: 0 }}>{f.icon}</div>
              <div>
                <div style={{ color: TEXT, fontSize: 16, fontWeight: 600, marginBottom: 3 }}>{f.title}</div>
                <div style={{ color: MUTED, fontSize: 15, lineHeight: 1.6 }}>{f.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
    </>
  );
}

/* ── HELP & FAQ ───────────────────────────────────────────────── */
const CONTACT_HOURS = "Mon–Fri, 9am–6pm EST";
const DEPT_ICONS: Record<string, React.ReactNode> = {
  "General": <MessageSquare size={18} />, "Information": <Info size={18} />,
  "Support": <LifeBuoy size={18} />, "Technical Support": <Wrench size={18} />,
  "Sales": <Briefcase size={18} />, "Partnerships": <Handshake size={18} />,
  "Affiliates": <Users size={18} />, "Legacy Claims": <FileText size={18} />,
  "Verification": <ShieldCheck size={18} />,
};
const FIELD: React.CSSProperties = {
  width: "100%", padding: "11px 14px", borderRadius: 10, fontSize: 16, color: TEXT,
  background: "rgba(7,10,18,0.6)", border: "1px solid rgba(91,110,225,0.22)", outline: "none",
};
const LABEL: React.CSSProperties = { color: SOFT, fontSize: 14, fontWeight: 600, marginBottom: 6, display: "block" };

/* Sends through POST /public/contact: the chosen department gets an email
   (replies come straight back to the sender) and a copy is kept. */
function ContactForm({ category, setCategory }: { category: string; setCategory: (c: string) => void }) {
  const [f, setF] = useState({ name: "", email: "", phone: "", subject: "", message: "", website: "" });
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.name.trim() || !/^\S+@\S+\.\S+$/.test(f.email) || !f.subject.trim() || !f.message.trim()) {
      setErr("Please fill in your name, a valid email, a subject and a message.");
      return;
    }
    setErr("");
    setSending(true);
    try {
      await publicApi.post("/contact", { category, ...f });
      setSent(true);
      setF({ name: "", email: "", phone: "", subject: "", message: "", website: "" });
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : "Your message could not be sent. Please email us directly.");
    } finally {
      setSending(false);
    }
  };
  if (sent) {
    return (
      <div id="contact-form" className="flex flex-col items-center gap-3 text-center py-6">
        <CheckCircle2 size={32} color="#6FAE8B" />
        <div style={{ ...DISPLAY, color: TEXT, fontSize: 22, fontWeight: 700 }}>Message sent</div>
        <div style={{ color: MUTED, fontSize: 16 }}>Our {category} team has it and will reply to your email address.</div>
        <button type="button" onClick={() => setSent(false)} style={{ color: HILITE, fontSize: 15, fontWeight: 600 }}>Send another message</button>
      </div>
    );
  }
  return (
    <form id="contact-form" onSubmit={submit} className="flex flex-col gap-4">
      {/* Honeypot for bots — hidden from people and screen readers. */}
      <input type="text" name="website" value={f.website} onChange={set("website")} tabIndex={-1} autoComplete="off" aria-hidden="true"
        style={{ position: "absolute", left: -10000, width: 1, height: 1, opacity: 0 }} />
      <div className="grid sm:grid-cols-2 gap-4">
        <label><span style={LABEL}>Your Name *</span><input style={FIELD} value={f.name} onChange={set("name")} placeholder="John Doe" autoComplete="name" /></label>
        <label><span style={LABEL}>Email Address *</span><input style={FIELD} type="email" value={f.email} onChange={set("email")} placeholder="john@example.com" autoComplete="email" /></label>
        <label><span style={LABEL}>Phone Number</span><input style={FIELD} type="tel" value={f.phone} onChange={set("phone")} placeholder="+1 (555) 123-4567" autoComplete="tel" /></label>
        <label><span style={LABEL}>Category</span>
          <select style={{ ...FIELD, appearance: "auto" }} value={category} onChange={e => setCategory(e.target.value)}>
            {FPD_EMAIL_DIRECTORY.map(d => <option key={d.label} value={d.label} style={{ background: CARD }}>{d.label}</option>)}
          </select>
        </label>
      </div>
      <label><span style={LABEL}>Subject *</span><input style={FIELD} value={f.subject} onChange={set("subject")} placeholder="How can we help?" /></label>
      <label><span style={LABEL}>Message *</span><textarea style={{ ...FIELD, minHeight: 140, resize: "vertical" }} value={f.message} onChange={set("message")} placeholder="Tell us more about your question or how we can help..." /></label>
      {err && <div style={{ color: "#F87171", fontSize: 14 }}>{err}</div>}
      <PrimaryBtn large className="w-full justify-center"><Send size={16} /> {sending ? "Sending…" : "Send Message"}</PrimaryBtn>
    </form>
  );
}

function Help() {
  const [open, setOpen] = useState<number | null>(null);
  // Support email / phone from System → Settings → General (blank = defaults).
  const { support } = usePlatform();
  const [category, setCategory] = useState(FPD_EMAIL_DIRECTORY[0].label);
  const startChat = () => {
    setCategory("Support");
    document.getElementById("contact-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const topCard = "p-7 rounded-2xl text-center glow-surface flex flex-col items-center";
  const topCardStyle: React.CSSProperties = { background: CARD, border: "1px solid rgba(91,110,225,0.22)" };
  const iconChip = (icon: React.ReactNode) => (
    <div className="flex items-center justify-center rounded-xl mb-4" style={{ width: 46, height: 46, background: `linear-gradient(135deg,${PRIMARY},${ACCENT})`, color: "#fff" }}>{icon}</div>
  );
  const faqs = [
    { q: "Who can access my vault?", a: "Only you and the contacts you specifically designate. Legacy Contacts must pass government-ID verification before any access is granted. You control exactly what each contact can see and when." },
    { q: "What happens to my data if I cancel?", a: "Your data stays in your account after you cancel, so you can come back and pick up where you left off. To have your account and everything in it permanently deleted, write to our support team and we will do it for you." },
    { q: "How does storage metering work?", a: "Every file you upload is counted toward your monthly storage allowance in gigabytes. Unused storage does not carry forward — it resets each billing cycle. On paid plans, storage above your allowance is billed per GB at your plan's overage rate (shown on each plan), never more than the monthly limit you set." },
    { q: "What happens after you pass away?", a: "Your designated Legacy Contact initiates the release process. They submit an end of life certification, complete identity verification, and our compliance team reviews the request — usually within 2–3 business days — before granting access." },
    { q: "Is Final Pass Down available on mobile?", a: "Yes. Final Pass Down is a Progressive Web App (PWA) that works on any device without an app store download." },
    { q: "Can I update my documents anytime?", a: "Yes. You can add, replace, or delete any document at any time. Your contacts only ever receive the most current version of your vault when access is triggered." },
    { q: "How do I verify my legacy contacts?", a: "You invite them by email from your Contacts Hub. They open the secure link and accept, and when ID checks are on they confirm who they are with a photo ID and a short selfie through Didit, our identity verification partner. You're emailed when they accept and when they're verified." },
    { q: "What is the difference between affiliate and partnership?", a: "Affiliates earn a commission per referred user for 12 months (capped per referral). Partners — typically businesses like law firms or financial advisors — earn recurring lifetime commissions on every account they refer, with no time cap." },
  ];
  return (
    <>
    <PageBanner poster="/media/help-bg.jpg" tone="warm" overlay={0.6} minHeight="100vh"
      kicker="Get in touch" title={<>Contact Us</>}
      sub={`Our team answers ${CONTACT_HOURS}. Most messages get a reply within one business day.`} />
    <section id="help" className="relative py-16 sm:py-28 px-6" style={{ background: "linear-gradient(180deg,#070A12,#0A1020,#070A12)" }}>
      <div className="max-w-6xl mx-auto">
        <div className="grid sm:grid-cols-2 gap-5 max-w-3xl mx-auto mb-16">
          <div className={topCard} style={topCardStyle}>
            {iconChip(<Mail size={20} />)}
            <div style={{ ...DISPLAY, color: TEXT, fontSize: 20, fontWeight: 700, marginBottom: 6 }}>Email Us</div>
            <a href={`mailto:${support.email || FPD_EMAIL.contact}`} className="transition-colors hover:text-white" style={{ color: HILITE, fontSize: 16.5, fontWeight: 600, marginBottom: 8, wordBreak: "break-all" }}>{support.email || FPD_EMAIL.contact}</a>
            <div style={{ color: MUTED, fontSize: 14.5 }}>For general inquiries — we'll route you to the right team</div>
          </div>
          <div className={topCard} style={topCardStyle}>
            {iconChip(<MessageSquare size={20} />)}
            <div style={{ ...DISPLAY, color: TEXT, fontSize: 20, fontWeight: 700, marginBottom: 6 }}>{support.phone ? "Call Us" : "Message Support"}</div>
            {support.phone
              ? <a href={`tel:${support.phone.replace(/[^\d+]/g, "")}`} className="transition-colors hover:text-white" style={{ color: HILITE, fontSize: 16.5, fontWeight: 600, marginBottom: 8 }}>{support.phone}</a>
              : <button onClick={startChat} className="transition-colors hover:text-white" style={{ color: HILITE, fontSize: 16.5, fontWeight: 600, marginBottom: 8 }}>Write to our support team</button>}
            <div style={{ color: MUTED, fontSize: 14.5 }}>{CONTACT_HOURS}</div>
          </div>
        </div>

        <div data-i18n="departments" className="grid lg:grid-cols-[1.15fr_1fr] gap-10 mb-20">
          <div>
            <div style={{ ...DISPLAY, fontSize: 27, fontWeight: 700, color: TEXT, marginBottom: 20 }}>Send Us a Message</div>
            <div className="p-6 sm:p-7 rounded-2xl glow-surface" style={{ background: CARD, border: "1px solid rgba(91,110,225,0.16)" }}>
              <ContactForm category={category} setCategory={setCategory} />
            </div>
          </div>
          <div>
            <div style={{ ...DISPLAY, fontSize: 27, fontWeight: 700, color: TEXT, marginBottom: 20 }}>Department Directory</div>
            <div className="flex flex-col gap-3">
              {FPD_EMAIL_DIRECTORY.map(d => (
                <div key={d.email} className="flex gap-4 p-4 rounded-2xl glow-surface" style={{ background: CARD, border: "1px solid rgba(91,110,225,0.16)" }}>
                  <div className="flex items-center justify-center rounded-xl flex-shrink-0" style={{ width: 40, height: 40, background: "rgba(91,110,225,0.18)", color: "#fff" }}>{DEPT_ICONS[d.label] ?? <Mail size={18} />}</div>
                  <div className="min-w-0">
                    <div style={{ color: TEXT, fontSize: 17, fontWeight: 600 }}>{d.label}</div>
                    <div style={{ color: MUTED, fontSize: 14.5, marginBottom: 2 }}>{d.note}</div>
                    {/* Break only after the "@" (break-all split "…finalpassdown.co / m"). */}
                    <a translate="no" href={`mailto:${d.email}`} className="transition-colors hover:text-white" style={{ color: HILITE, fontSize: 14.5, overflowWrap: "anywhere" }}>{d.email.split("@")[0]}@<wbr />{d.email.split("@")[1]}</a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="max-w-3xl mx-auto">
        <div style={{ ...DISPLAY, fontSize: 25, fontWeight: 700, color: TEXT, marginBottom: 20, textAlign: "center" }}>Frequently Asked Questions</div>
        <div className="flex flex-col gap-3 fpd-stagger">
          {faqs.map((faq, i) => (
            <div key={i} className="rounded-2xl overflow-hidden" style={{ border: "1px solid rgba(91,110,225,0.16)" }}>
              <button className="w-full flex items-center justify-between px-6 py-5" onClick={() => setOpen(open === i ? null : i)}
                style={{ background: open === i ? "rgba(91,110,225,0.08)" : CARD, textAlign: "left" }}>
                <span style={{ color: TEXT, fontSize: 19, fontWeight: 500 }}>{faq.q}</span>
                <ChevronDown size={16} color="#FFFFFF" style={{ transform: open === i ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.2s", flexShrink: 0 }} />
              </button>
              {open === i && (
                <div className="px-6 pb-5 pt-1" style={{ background: "rgba(91,110,225,0.04)", color: SOFT, fontSize: 17.5, lineHeight: 1.85 }}>{faq.a}</div>
              )}
            </div>
          ))}
        </div>
        </div>
      </div>
    </section>
    </>
  );
}

/* ── FOOTER ───────────────────────────────────────────────────── */
/* Only links that lead somewhere real. The Legal column opens FPD's own
   pages (src/app/legal, wording from FPD's legal set of October 2026). */
const FOOTER_COLS: [string, string[]][] = [
  ["Platform", ["Dashboard", "Document Vault", "Final Wishes", "Medical Info", "Financial Records", "Personal Assets", "Family & Memories", "Contacts Hub"]],
  ["Programs", ["Affiliate Program", "Business Partnerships", "White Label Solutions", "White Glove Service"]],
  ["Resources", ["Help Center", "Security Overview", "Pricing"]],
  ["Company", ["About Us", "How It Works", "Contact"]],
  ["Legal", ["Terms of Service", "Privacy Policy", "Refund & Cancellation", "Security & Trust"]],
];
/* Footer links that are pages of their own rather than sections of this one. */
const FOOTER_PAGES: Record<string, string> = {
  "Terms of Service": "/terms", "Privacy Policy": "/privacy",
  "Refund & Cancellation": "/refund-policy", "Security & Trust": "/security",
  "Security Overview": "/security",
};

function Footer({ onStart, onNavigate, onAdminLogin, onPartnerPortal, onConciergeLogin }:
  { onStart: () => void; onNavigate: (id: string) => void; onAdminLogin?: () => void; onPartnerPortal?: () => void; onConciergeLogin?: () => void }) {
  const linkTargets: Record<string, string> = {
    "Document Vault": "features", "Final Wishes": "features", "Medical Info": "features",
    "Financial Records": "features", "Personal Assets": "features", "Family & Memories": "features",
    "Contacts Hub": "features", "Affiliate Program": "affiliates", "Business Partnerships": "partners",
    "White Label Solutions": "white-label", "Help Center": "help", "Security Overview": "security",
    "About Us": "about", "Contact": "help", "White Glove Service": "white-glove", "Pricing": "pricing",
    "How It Works": "how-it-works",
  };
  return (
    <footer className="relative px-6 pt-16 pb-8" style={{ background: "#050810", borderTop: "1px solid rgba(91,110,225,0.14)" }}>
      <div className="max-w-7xl mx-auto">
        <div className="grid md:grid-cols-2 lg:grid-cols-7 gap-10 mb-12">
          <div className="lg:col-span-2">
            <div className="flex items-center mb-4">
              <FpdLogo width={220} glow />
            </div>
            <p style={{ color: MUTED, fontSize: 16, lineHeight: 1.7, maxWidth: 300, marginBottom: 12 }}>
              The secure digital vault for everything that matters — prepared by you, passed down to those you love.
            </p>
            <p style={{ color: FAINT, fontSize: 14 }}>AES-256 Encrypted at Rest · TLS in Transit · Two-Step Verification</p>
            <div className="mt-5"><PrimaryBtn onClick={onStart}>Get Started</PrimaryBtn></div>
          </div>
          {FOOTER_COLS.map(([title, links]) => (
            <div key={title}>
              <div style={{ color: FAINT, fontSize: 14, letterSpacing: "0.1em", textTransform: "uppercase", ...MONO, marginBottom: 14 }}>{title}</div>
              <div data-i18n="footer" className="flex flex-col gap-2.5">
                {links.map((l, i) => FOOTER_PAGES[l] ? (
                  <a key={`${l}-${i}`} href={FOOTER_PAGES[l]} className="text-left transition-colors hover:text-white" style={{ color: MUTED, fontSize: 17.5 }}>{l}</a>
                ) : (
                  <button key={`${l}-${i}`} onClick={() => { const t = linkTargets[l]; if (t) onNavigate(t); else onStart(); }} className="text-left transition-colors hover:text-white" style={{ color: MUTED, fontSize: 17.5 }}>{l}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 pt-8" style={{ borderTop: "1px solid rgba(91,110,225,0.1)" }}>
          <span style={{ color: FAINT, fontSize: 16 }}>© {new Date().getFullYear()} Final Pass Down, LLC. All rights reserved.</span>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {["PWA · Installs on iOS, Android & Desktop"].map(p => (
              <span key={p} className="px-3 py-1 rounded-lg text-xs" style={{ background: "rgba(91,110,225,0.08)", color: "#6FAE8B", border: "1px solid rgba(91,110,225,0.2)", ...MONO }}>{p}</span>
            ))}
            {onPartnerPortal && (
              <button onClick={onPartnerPortal} className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all" style={{ background: "rgba(72,187,120,0.1)", color: "#D99A6B", border: "1px solid rgba(72,187,120,0.3)", ...MONO, letterSpacing: "0.06em" }}>
                <Handshake size={11} /> PARTNER PORTAL
              </button>
            )}
            {onConciergeLogin && (
              <button onClick={onConciergeLogin} className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all" style={{ background: "rgba(126,107,216,0.1)", color: "#A98CC7", border: "1px solid rgba(126,107,216,0.3)", ...MONO, letterSpacing: "0.06em" }}>
                <Star size={11} /> CONCIERGE STAFF
              </button>
            )}
            {onAdminLogin && (
              <button onClick={onAdminLogin} className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all" style={{ background: "rgba(91,110,225,0.12)", color: "#6FAE8B", border: "1px solid rgba(91,110,225,0.35)", ...MONO, letterSpacing: "0.06em" }}>
                <Lock size={11} /> MASTER ADMIN LOGIN
              </button>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}

/* ── ROOT EXPORT ──────────────────────────────────────────────── */
const LANDING_PAGES = new Set(["about", "how-it-works", "features", "security", "pricing", "affiliates", "partners", "white-label", "white-glove", "help"]);

export function LandingPage({ onGetStarted, onSignIn, onAdminLogin, onPartnerPortal, onConciergeLogin, onApplyWhiteLabel }:
  { onGetStarted: () => void; onSignIn?: () => void; onAdminLogin?: () => void; onPartnerPortal?: () => void; onConciergeLogin?: () => void; onApplyWhiteLabel?: (tier: string) => void }) {
  if (typeof window !== "undefined") (window as any).__adminLogin = onAdminLogin;
  /* The public page lives in the URL (/?page=pricing) and every move pushes a
     history entry, so the browser / phone Back button returns to the previous
     page instead of leaving the site (client call, 2026-11-23). Other query
     params (e.g. ?ref= referral codes) are kept. */
  const location = useLocation();
  const routerNavigate = useNavigate();
  const requested = new URLSearchParams(location.search).get("page");
  const page = requested && LANDING_PAGES.has(requested) ? requested : "home";
  const navigate = (id: string) => {
    const sp = new URLSearchParams(window.location.search);
    if ((sp.get("page") || "home") === id) { scrollToTop(); return; }
    if (id === "home") sp.delete("page"); else sp.set("page", id);
    const q = sp.toString();
    routerNavigate({ pathname: "/", search: q ? `?${q}` : "" });
  };
  useEffect(() => { scrollToTop(); }, [page]);
  let pageContent: React.ReactNode;
  let home = false;
  switch (page) {
    case "about": pageContent = <About onStart={onGetStarted} />; break;
    case "how-it-works": pageContent = <><HowItWorks /><SiteAdBanner placement="site-how-it-works" /><ContactsStory onNavigate={navigate} /></>; break;
    case "features": pageContent = <><Features /><SiteAdBanner placement="site-features" /><MemoriesStory onStart={onGetStarted} /></>; break;
    case "security": pageContent = <><Security /><SiteAdBanner placement="site-security" /><FamilyStory onStart={onGetStarted} /></>; break;
    case "pricing": pageContent = <><Pricing onStart={onGetStarted} /><SiteAdBanner placement="site-pricing" /><FamilyPetsStory onStart={onGetStarted} /></>; break;
    case "affiliates": pageContent = <Affiliates onStart={onGetStarted} />; break;
    case "partners": pageContent = <Partnerships onStart={onGetStarted} />; break;
    case "white-label": pageContent = <WhiteLabel onApply={onApplyWhiteLabel} />; break;
    case "white-glove": pageContent = <WhiteGlove onStart={onGetStarted} />; break;
    case "help": pageContent = <Help />; break;
    default: home = true; pageContent = <Hero onStart={onGetStarted} onNavigate={navigate} />; break;
  }
  return (
    <div className="fpd-landing" style={{ fontFamily: "var(--font-body)", background: BG, color: TEXT, overflowX: "hidden" }}>
      <style>{LANDING_CSS}</style>
      <TopNav onStart={onGetStarted} onSignIn={onSignIn ?? onGetStarted} page={page} onNavigate={navigate} />
      <main>
        <div key={page} className="fpd-stagger">
          {pageContent}
        </div>
        {/* Home is only the opening banner, so it has its own placement. */}
        <SiteAdBanner key={page} placement={home ? "site-home" : "site-footer"} />
      </main>
      <Footer onStart={onGetStarted} onNavigate={navigate} onAdminLogin={onAdminLogin} onPartnerPortal={onPartnerPortal} onConciergeLogin={onConciergeLogin} />
    </div>
  );
}
