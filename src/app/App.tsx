import React, { useState, useEffect, useCallback } from "react";
import { FloatingLanguage } from "./i18n/LanguageSwitcher";
import { AccountLanguage } from "./i18n/AccountLanguage";
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation, useParams } from "react-router";
import { Toaster, toast } from "sonner";
import { supabase } from "./services/supabase";
import { trackPageView, trackHeartbeat, HEARTBEAT_INTERVAL_MS } from "./services/engagement";
import { DemoProvider, useDemo } from "./context/DemoContext";
import { LockedPortalBanner, PlanWall, PastDueBanner, StarterPassBanner, type PlanWallReason } from "./components/PlanWall";
import { starterDaysLeft, starterPassEnded, useStarterPass } from "./utils/planCatalog";
import { usePaymentReturn } from "./hooks/usePaymentReturn";
import { captureReferral } from "./utils/referral";

// An affiliate link (/r/CODE or ?ref=CODE) is remembered before anything
// renders, so it survives the visitor browsing around before signing up.
captureReferral();
import { LegacyClaimSubmit } from "./components/LegacyClaimSubmit";
import { VaultResetPage } from "./components/VaultResetPage";
import { ContactAcceptPage } from "./components/ContactAcceptPage";
import { AccessPortal } from "./components/AccessPortal";
import { listSharedOwners } from "./services/contactAccess";
import { PortalNotice } from "./components/PortalNotice";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { AdBanner, MEMBER_AD_PLACEMENTS } from "./components/ads/AdBanner";
import { identityGateBlocks, OnboardingIdentityGate, PeriodicCheckBanner, useOnboardingIdentity } from "./components/identity/OnboardingIdentityGate";
import { usePlatform, hiddenPages } from "./services/platform";
import { adminApi } from "./services/adminApi";
import { useAdminFetch } from "./hooks/useAdminFetch";
import { Wrench, Heart, UserX, Lock, CreditCard } from "lucide-react";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { WhiteLabelProvider } from "./context/WhiteLabelContext";
import { WLPackagesProvider } from "./context/WLPackagesContext";
import { WLEntitlementProvider } from "./context/WLEntitlementContext";
import { UserLogin } from "./components/UserLogin";
import { ResetPasswordPage } from "./components/ResetPasswordPage";
import { LovedOneMessagePage } from "./components/LovedOneMessagePage";
import { TwoFactorGate } from "./components/twofa/TwoFactorGate";
import { UserSignup } from "./components/UserSignup";
import { signOut } from "./services/auth";
import { IdleSignOut, useIdleLimit } from "./components/IdleSignOut";
import { LegalPage } from "./components/legal/LegalPage";
import { OnboardingConsent, useLegalConsent } from "./components/OnboardingConsent";
import { LEGAL_DOCS } from "./legal";

/* User portal */
import { Layout, OPEN_WITHOUT_PLAN, type PageId } from "./components/Layout";
import { LandingPage } from "./components/LandingPage";
import { UserDashboard } from "./components/UserDashboard";
import { StorageUsage } from "./components/StorageUsage";
import { FinalWishes } from "./components/FinalWishes";
import { WillsAndTrusts } from "./components/WillsAndTrusts";
import { JobHistory } from "./components/JobHistory";
import { DaycareInfo } from "./components/DaycareInfo";
import { IDKeeper } from "./components/IDKeeper";
import { FavoritePlaces } from "./components/FavoritePlaces";
import { TravelPlanner } from "./components/TravelPlanner";
import { KidsActivities } from "./components/KidsActivities";
import { Warranties } from "./components/Warranties";
import { MedicalInfo } from "./components/MedicalInfo";
import { FinancialRecords } from "./components/FinancialRecords";
import { ReceiptsExpenses } from "./components/ReceiptsExpenses";
import { PersonalAssets } from "./components/PersonalAssets";
import { Utilities } from "./components/Utilities";
import { FamilyMemories } from "./components/FamilyMemories";
import { PetRecords } from "./components/PetRecords";
import { ContactsHub } from "./components/ContactsHub";
import { OrganizeHub } from "./components/OrganizeHub";
import { LifeCalendar } from "./components/LifeCalendar";
import { AffiliateProgram } from "./components/AffiliateProgram";
import { DigitalFileCabinet } from "./components/DigitalFileCabinet";
import { FamilyFriends } from "./components/FamilyFriends";
import { DigitalDiary } from "./components/DigitalDiary";
import { MessagesToLovedOnes } from "./components/MessagesToLovedOnes";
import { VitalClone } from "./components/VitalClone";
import { PasswordManager } from "./components/PasswordManager";
import { VaultUnlock } from "./components/VaultUnlock";
import { SubscriptionManager } from "./components/SubscriptionManager";
import { LegacyContinuationFee } from "./components/LegacyContinuationFee";
import { DisasterRecovery } from "./components/DisasterRecovery";
import { PartnerOnboarding } from "./components/PartnerOnboarding";
import { isPartnerOnly, partnerApi } from "./services/partnerApi";
import { WhiteLabelOnboarding } from "./components/WhiteLabelOnboarding";
import { PartnerOnboardingAdmin } from "./components/admin/PartnerOnboardingAdmin";
import { AIAgent } from "./components/AIAgent";

/* Admin portal */
import { AdminLogin } from "./components/admin/AdminLogin";
import { AdminInviteAccept } from "./components/admin/AdminInviteAccept";
import { AdminLayout, type AdminPageId } from "./components/admin/AdminLayout";
import { MasterAdmin } from "./components/admin/MasterAdmin";
import { AdminSettings } from "./components/admin/AdminSettings";
import { PaymentProcessors } from "./components/admin/PaymentProcessors";
import { IdentityCenter } from "./components/admin/IdentityCenter";
import { Advertising } from "./components/admin/Advertising";
import { PayoutManagement } from "./components/admin/PayoutManagement";
import { SubscriptionConfig } from "./components/admin/SubscriptionConfig";
import { AffiliateAdmin } from "./components/admin/AffiliateAdmin";
import { PartnershipAdmin } from "./components/admin/PartnershipAdmin";
import { EnterpriseAPI } from "./components/EnterpriseAPI";
import { EmailTemplates } from "./components/admin/EmailTemplates";
import { WhiteLabelConfig } from "./components/WhiteLabelConfig";
import { ContinuationFeeAdmin } from "./components/admin/ContinuationFeeAdmin";
import { WhiteGloveAdmin } from "./components/admin/WhiteGloveAdmin";
import { WhiteGloveService } from "./components/WhiteGloveService";
import { WaiverPublicPage } from "./components/WaiverForm";
import { AccountSettings } from "./components/AccountSettings";
import { CryptoMerchant } from "./components/admin/CryptoMerchant";
import { AdminRoles } from "./components/admin/AdminRoles";
import { ConciergeLogin } from "./components/ConciergeLogin";
import { ConciergePortal } from "./components/ConciergePortal";
import { PlaidOAuthReturn } from "./components/plaid/PlaidOAuthReturn";
import { VerifyReturn } from "./components/identity/VerifyReturn";
import { CardSavedPage } from "./components/billing/CardSavedPage";
import { getMyConciergeProfile, type ConciergeEmployee } from "./services/conciergeStaff";
import {
  isAdminAuthed, setAdminAuthed, clearAdminAuthed,
  // The concierge flag no longer gates anything — kept only to clear stale
  // values written before that portal moved onto real Supabase auth.
  clearConciergeEmployeeId,
} from "./services/authSession";

const TOASTER_STYLE = {
  background: "rgba(8,15,26,0.98)",
  border: "1px solid rgba(91,110,225,0.25)",
  color: "#E8EDF5",
  fontFamily: "var(--font-body)",
  fontSize: 16,
  borderRadius: 12,
  backdropFilter: "blur(16px)",
};

/* ── Floating demo nav — bottom-right, sits just below the AI Assistant ── */
type DemoTab = { path: string; label: string };

const DEMO_TABS: DemoTab[] = [
  { path: "/",                  label: "🏠 Landing" },
  { path: "/dashboard",         label: "👤 User Portal" },
  { path: "/admin/login",       label: "🔐 Admin Login" },
  { path: "/admin",             label: "👑 Admin Portal" },
  { path: "/partner",           label: "🤝 Partner Portal" },
  { path: "/concierge/login",   label: "⭐ Concierge Login" },
  { path: "/concierge",         label: "⭐ Concierge Portal" },
];

function DemoBar() {
  /* Dev-only. goTo() below establishes an admin or concierge session without
     asking for credentials, which is a convenience on a developer machine and
     an authentication bypass on a public site — the switcher is rendered on
     the landing page, so anyone could walk into the admin portal.

     import.meta.env.DEV is replaced at build time, so in a production bundle
     this reads `if (true) return null` and the rest is dropped entirely
     rather than merely hidden. The guard sits above every hook, and because
     the value is a compile-time constant the hook order stays stable. */
  if (!import.meta.env.DEV) return null;

  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);

  function goTo(tab: DemoTab) {
    // The demo switcher stays frictionless: jumping straight into a gated
    // portal establishes the session on the fly instead of bouncing to login.
    if (tab.path === "/admin") setAdminAuthed();
    // /concierge is real Supabase auth now and cannot be short-circuited; its
    // route guard bounces to the staff sign-in like any other visitor.
    navigate(tab.path);
    setOpen(false);
  }

  return (
    /* right:24 aligns with AI Assistant (right-6 = 24px). top of this pill sits ~8px below the AI button. */
    <div className="fpd-demo" style={{ zIndex:9999, fontFamily:"var(--font-mono)" }}>
      <style>{`
        .fpd-demo{position:fixed;bottom:24px;right:24px;}
        .fpd-demo .demo-panel{background:linear-gradient(180deg,#0D1421 0%,#0A0F1A 100%);border:1.5px solid rgba(91,110,225,0.4);box-shadow:0 0 0 1px rgba(91,110,225,0.1),0 8px 40px rgba(0,0,0,0.6),0 0 18px -8px rgba(91,110,225,0.35);backdrop-filter:blur(20px);}
        .fpd-demo .demo-tab{color:#8A9AB8;background:transparent;border:1px solid transparent;transition:background .16s ease,color .16s ease,box-shadow .16s ease;}
        .fpd-demo .demo-tab:hover{background:rgba(91,110,225,0.14);color:#C7CEE8;}
        .fpd-demo .demo-tab.on{background:linear-gradient(180deg,#7E6BD8,#5B6EE1);color:#fff;box-shadow:0 6px 16px -8px rgba(91,110,225,0.8);}
        .fpd-demo .demo-tab.on:hover{filter:brightness(1.08);}
        .fpd-demo .demo-toggle{display:flex;align-items:center;justify-content:center;width:58px;height:58px;padding:0;border-radius:50%;font-size:22.5px;font-weight:700;cursor:pointer;color:#fff;background:linear-gradient(180deg,#7E6BD8,#5B6EE1);border:1px solid rgba(255,255,255,0.08);box-shadow:0 14px 34px -12px rgba(91,110,225,0.8),inset 0 1px 0 rgba(255,255,255,0.08);transition:transform .18s ease,filter .18s ease;}
        .fpd-demo .demo-toggle:hover{transform:translateY(-2px);filter:brightness(1.06);}
        @media (max-width:480px){
          .fpd-demo{bottom:18px;right:16px;}
          .fpd-demo .demo-toggle{width:48px;height:48px;font-size:19px;}
        }
      `}</style>
      {open && (
        <div className="demo-panel" style={{
          position:"absolute", bottom:"calc(100% + 8px)", right:0,
          borderRadius:14, padding:"8px 6px",
          display:"flex", flexDirection:"column", gap:3, minWidth:190,
        }}>
          <div style={{ color:"rgba(255,255,255,0.34)", fontSize:10, letterSpacing:"0.15em", padding:"2px 8px 4px", fontWeight:700 }}>DEMO MODE — SWITCH VIEW</div>
          {DEMO_TABS.map(t => (
            <button key={t.path} onClick={() => goTo(t)}
              className={`demo-tab${location.pathname===t.path ? " on" : ""}`}
              style={{ padding:"7px 12px", borderRadius:9, fontSize:14, fontWeight:700, cursor:"pointer", textAlign:"left" }}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      <button onClick={() => setOpen(!open)} className="demo-toggle" title="Switch Demo View" aria-label="Switch Demo View">
        👤
      </button>
    </div>
  );
}

/* ── Arriving from an auth email ─────────────────────────────────────
   Supabase's confirmation and invite links come back with the result in the
   URL hash (#access_token=…&type=signup, or #error_code=otp_expired…).
   supabase-js signs the user in from it and then clears the hash, so it is read
   here, when the module first runs, before that happens. */
const AUTH_LINK_HASH = new URLSearchParams(window.location.hash.replace(/^#/, ""));
const ARRIVED_SIGNED_IN_FROM_EMAIL =
  AUTH_LINK_HASH.has("access_token") &&
  ["signup", "invite", "magiclink"].includes(AUTH_LINK_HASH.get("type") ?? "");
const EMAIL_LINK_ERROR = AUTH_LINK_HASH.get("error_code")
  ? (AUTH_LINK_HASH.get("error_code") === "otp_expired"
      ? "That email link has expired or was already used. Sign in below, or use \"Forgot password\" if you need a new link."
      : "That email link didn't work. Sign in below, or try the link again.")
  : null;

/* ── Landing ─────────────────────────────────────────────────────── */
function LandingRoute() {
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  /* Confirmation links sent before they pointed at /dashboard (and any that
     fall back to the Site URL) land here, already signed in: carry on to the
     dashboard instead of showing the homepage and asking for a second sign-in.
     A signed-in member who simply visits the homepage still sees it. */
  useEffect(() => {
    if (ARRIVED_SIGNED_IN_FROM_EMAIL && !loading && session) navigate("/dashboard", { replace: true });
    else if (EMAIL_LINK_ERROR && !loading && !session) navigate("/login", { replace: true });
  }, [loading, session, navigate]);
  return (
    <div className="w-full" style={{ fontFamily:"var(--font-body)" }}>
      <LandingPage
        onGetStarted={() => navigate("/signup")}
        onSignIn={() => navigate("/login")}
        onPartnerPortal={() => navigate("/partner/login")}
        onApplyWhiteLabel={tier => navigate(`/partner/onboard?tier=${tier}`)}
      />
      {/* No floating Ask Carlos circle on the website: it was large and in the
          way, and Carlos belongs in the sidebar after login (client 12-19, item 28). */}
      <DemoBar/>
    </div>
  );
}

/* ── User login / signup ─────────────────────────────────────────── */
function UserLoginRoute() {
  const navigate = useNavigate();
  const location = useLocation();
  // ?next= brings a signed-out user back to the link they opened. Only these
  // pages are allowed, so the parameter can't send anyone elsewhere.
  const next = safeNext(location.search);
  const afterLogin = next ?? "/dashboard";
  return (
    <div className="size-full">
      <UserLogin
        onLogin={() => navigate(afterLogin)}
        onGoSignup={() => navigate(next ? `/signup?next=${encodeURIComponent(next)}` : "/signup")}
        onBackToSite={() => navigate("/")}
        notice={EMAIL_LINK_ERROR ?? undefined}
      />
    </div>
  );
}

/** The ?next= targets sign-in and sign-up may return to: the vault reset
 *  link, a contact invite (migration 046) and the Access Portal. */
function safeNext(search: string): string | null {
  const next = new URLSearchParams(search).get("next");
  return next && /^(\/vault-reset\/[0-9a-f]{64}|\/contact-accept\/[0-9a-f]{64}|\/access|\/partner(\?ref=[A-Za-z0-9-]{1,20})?|\/partner\/onboard(\?tier=[\w-]{1,60})?)$/.test(next) ? next : null;
}

function UserSignupRoute() {
  const navigate = useNavigate();
  const location = useLocation();
  // A contact invited from /contact-accept/:token comes back there.
  const afterSignup = safeNext(location.search);
  // System → Settings → Feature Flags → Public Signup.
  const platform = usePlatform();
  if (platform.ready && !platform.flags.publicSignup) {
    return (
      <PortalNotice icon={<UserX size={30} color="#D9A55E"/>} kicker="SIGN-UPS CLOSED" title="New accounts are not open right now"
        body="Final Pass Down is not accepting new sign-ups at the moment. If you already have an account you can still sign in."
        actionLabel="Go to sign in" onAction={() => navigate("/login")}/>
    );
  }
  return (
    <div className="size-full">
      <UserSignup
        onSignedUp={() => navigate(afterSignup ?? "/dashboard")}
        onGoLogin={() => navigate(afterSignup ? `/login?next=${encodeURIComponent(afterSignup)}` : "/login")}
        onBackToSite={() => navigate("/")}
        afterConfirmPath={afterSignup ?? "/dashboard"}
      />
    </div>
  );
}

/* ── User portal (gated — redirects to /login without a session) ──── */
function UserRoute() {
  const navigate = useNavigate();
  const { session, authUser, loading, twoFactorPending, refreshTwoFactor } = useAuth();
  const { user } = useDemo();
  const platform = usePlatform();
  // Back from Stripe Checkout (?payment=success|cancelled).
  const { confirming } = usePaymentReturn();
  /* The portal's page lives in the URL (/dashboard?page=file-cabinet — the
     same param the PWA home-screen shortcuts use). Every move pushes a history
     entry, so the browser / phone Back button steps back through screens
     instead of leaving the portal, and a refresh stays on the same screen.
     `fpdDepth` in the entry's state counts in-portal steps, so the on-screen
     Back button knows whether there is a screen to go back to. */
  const location = useLocation();
  const userPage = (new URLSearchParams(location.search).get("page") as PageId) || "dashboard";
  // `tab` opens a page on one of its tabs (account-settings → "security").
  const setUserPage = useCallback((p: PageId, tab?: string) => {
    const sp = new URLSearchParams(window.location.search);
    if ((sp.get("page") || "dashboard") === p) return;
    sp.set("page", p);
    if (tab) sp.set("tab", tab); else sp.delete("tab");
    const depth = (window.history.state?.usr?.fpdDepth as number | undefined) ?? 0;
    navigate({ pathname: "/dashboard", search: `?${sp}` }, { state: { fpdDepth: depth + 1 } });
  }, [navigate]);
  const canGoBack = ((location.state as { fpdDepth?: number } | null)?.fpdDepth ?? 0) > 0;
  const goBack = useCallback(() => {
    if (canGoBack) navigate(-1); else setUserPage("dashboard");
  }, [canGoBack, navigate, setUserPage]);

  // Any screen can move to another page with goToPage() (utils/goToPage.ts).
  useEffect(() => {
    const onNav = (e: Event) => { const p = (e as CustomEvent<string>).detail; if (p) setUserPage(p as PageId); };
    window.addEventListener("fpd:navigate", onNav);
    return () => window.removeEventListener("fpd:navigate", onNav);
  }, [setUserPage]);

  // Product-usage telemetry (migration 021) — every screen funnels through
  // this one `userPage` state, so this is the single place to log a page
  // view rather than instrumenting ~30 individual screen components.
  useEffect(() => {
    if (!authUser) return;
    trackPageView(authUser.id, userPage);
  }, [authUser, userPage]);

  // Someone who is also a Legacy/Guardian Contact gets a "Shared with me"
  // link in the sidebar (migration 046). Quietly absent if the call fails.
  const [hasShared, setHasShared] = useState(false);
  // The plan picker, opened over the locked dashboard (account with no plan).
  const [plansOpen, setPlansOpen] = useState(false);
  useEffect(() => {
    if (!authUser) return;
    listSharedOwners().then(o => setHasShared(o.length > 0)).catch(() => setHasShared(false));
  }, [authUser]);

  // The header shortcut to the admin portal is for admins only; customers
  // never see it. (The server decides admin access; this only hides a button.)
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    if (!authUser) { setIsAdmin(false); return; }
    supabase.from("users").select("is_admin").eq("id", authUser.id).maybeSingle()
      .then(({ data }) => setIsAdmin(Boolean((data as { is_admin?: boolean } | null)?.is_admin)), () => setIsAdmin(false));
  }, [authUser]);

  // The onboarding clickwrap (Terms, Privacy, arbitration and the four other
  // acknowledgements). Every member accepts the current version once.
  const legal = useLegalConsent(authUser?.id);

  // Starter is $1.99 once for 14 days. The database moves an ended pass back
  // to "no plan" every 15 minutes; this closes the vault on the dot.
  const starter = useStarterPass(authUser?.id, user.plan);

  // "We put security first": after paying, a new member verifies their ID
  // once (client 12-16; Admin → Identity Checks switches it).
  const hasPlan = user.plan !== "none" && user.planStatus !== "cancelled";
  const idGate = useOnboardingIdentity(authUser?.id, hasPlan);

  useEffect(() => {
    if (!authUser) return;
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") trackHeartbeat(authUser.id, userPage);
    }, HEARTBEAT_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [authUser, userPage]);

  if (loading) return null;
  if (!session) return <Navigate to="/login" replace/>;
  // A Partner Portal login (lib/partners.ts) has no member dashboard: it
  // always opens the partner dashboard, whichever page it signed in from.
  if (isPartnerOnly(session.user)) return <Navigate to="/partner" replace/>;
  // A restored session (persistSession) can be valid and still owe a second
  // factor — the sign-in screen's own challenge never ran for it.
  if (twoFactorPending) return <TwoFactorGate onCancelled={() => navigate("/login")}/>;

  const leave = () => { signOut(); navigate("/"); };

  // An account marked deceased by an admin is frozen: nothing in it can be
  // opened or changed from its own sign-in. Legacy contacts reach it through
  // the claim process instead.
  if (user.deceasedAt) {
    return (
      <PortalNotice icon={<Heart size={30} color="#FC8181"/>} kicker="ACCOUNT FROZEN" title="This account has been frozen"
        body={"Final Pass Down has been notified that this account holder has passed away, so the account can no longer be signed in to.\n\nIf you are a legacy contact, please use the secure claim link sent to you. If this is a mistake, contact Final Pass Down support."}
        actionLabel="Sign out" onAction={leave}/>
    );
  }

  // Suspended by an admin (Master Admin → Users → Suspend Account). The data
  // is kept; the account simply can't be used until an admin reinstates it.
  if (user.suspended) {
    return (
      <PortalNotice icon={<Lock size={30} color="#D9A55E"/>} kicker="ACCOUNT SUSPENDED" title="This account is suspended"
        body={"Your Final Pass Down account has been suspended, so it can't be used right now. Nothing in it has been deleted.\n\nIf you think this is a mistake, please contact Final Pass Down support."}
        actionLabel="Sign out" onAction={leave}/>
    );
  }

  // System → Settings → General → Maintenance Mode.
  if (platform.maintenance) {
    return (
      <PortalNotice icon={<Wrench size={30} color="#D9A55E"/>} kicker="MAINTENANCE" title="We'll be right back"
        body={platform.maintenanceMsg || "We're performing scheduled maintenance. We'll be back shortly."}
        actionLabel="Sign out" onAction={leave}/>
    );
  }

  // Before anything in the vault opens, and before choosing a plan: the five
  // legal disclosures and checkboxes. Fails closed — if the agreement can't be
  // loaded, the member gets Retry, not the dashboard.
  if (legal.gate.kind !== "ok") {
    return <OnboardingConsent gate={legal.gate} email={authUser?.email} onAccepted={legal.accepted}
      onRetry={legal.retry} onSignOut={leave}/>;
  }

  // Pages whose feature flag is switched off fall back to the dashboard.
  const hidden = hiddenPages(platform.flags);

  // There is no free plan (migration 059). An account that hasn't bought a
  // plan yet ("none") chooses one before the vault opens; a paid (or comped)
  // plan that ended — cancelled, or the card kept failing — gets the same
  // choice, worded as reactivating. Nothing stored is lost.
  // Wait for the Starter pass before choosing between vault and wall, so an
  // ended Starter never flashes the vault and a used one is never re-offered.
  if (!starter.loaded && (user.plan === "none" || user.plan === "starter")) return null;
  const starterEnded = starterPassEnded(starter.pass);
  const walled = user.plan === "none" || user.planStatus === "cancelled" || (user.plan === "starter" && starterEnded);
  // Just paid: the webhook lifts the wall within seconds, so don't flash it.
  if (walled && confirming) {
    return (
      <PortalNotice icon={<CreditCard size={30} color="#5B6EE1"/>} kicker="PAYMENT RECEIVED" title="Confirming your payment…"
        body={"Thanks! Your plan is being activated. This usually takes a few seconds."}
        actionLabel="Sign out" onAction={leave}/>
    );
  }
  if (walled) {
    // Locked dashboard (client, 12-07 and 12-16): the member lands on the real
    // dashboard and menu, but no button works until they choose a plan. A
    // click says so ("You must choose a plan to get access") with a "Choose a
    // plan" button; the plans open only from that button or the banner, not
    // by themselves. The database still refuses uploads without a plan —
    // this is the UI side.
    const reason: PlanWallReason = starterEnded && (user.plan === "none" || user.plan === "starter") ? "starter_ended" : user.plan === "none" ? "choose" : "cancelled";
    const pickerOpen = plansOpen;
    const openPicker = () => { toast.dismiss("need-plan"); setPlansOpen(true); };
    const closePicker = () => setPlansOpen(false);
    const needPlan = () => {
      toast("You must choose a plan to get access", {
        id: "need-plan",
        description: reason === "choose"
          ? "No feature works until you choose a plan. Your plan unlocks everything on your dashboard."
          : "Everything you stored is safe. Choose a plan to unlock your vault again.",
        action: { label: "Choose a plan", onClick: openPicker },
        duration: 6000,
      });
    };
    // A link straight to a feature (?page=file-cabinet) lands on the dashboard.
    // Account & Profile stays open, so a password can always be changed (client 12-27).
    if (!OPEN_WITHOUT_PLAN.has(userPage)) return <Navigate to="/dashboard" replace/>;
    // Capture phase, so no button, link, field or drop zone in the page acts.
    const block = (e: React.SyntheticEvent) => { e.preventDefault(); e.stopPropagation(); needPlan(); };
    return (
      <div className="size-full" style={{ fontFamily:"var(--font-body)" }}>
        <Layout
          currentPage={userPage}
          onNavigate={p => { if (OPEN_WITHOUT_PLAN.has(p)) setUserPage(p); else needPlan(); }}
          onBack={goBack}
          onGoAdmin={isAdmin ? () => navigate("/admin/login") : undefined}
          onSignOut={leave}
          onOpenShared={hasShared ? () => navigate("/access") : undefined}
          onLocked={needPlan}
        >
          <LockedPortalBanner reason={reason} onChoose={openPicker}/>
          {userPage === "account-settings" ? (
            <ErrorBoundary key={userPage} label={userPage}><AccountSettings/></ErrorBoundary>
          ) : (
          <div aria-disabled="true"
            onClickCapture={block} onSubmitCapture={block} onDropCapture={block}
            onMouseDownCapture={e => e.preventDefault()} onDragOverCapture={e => e.preventDefault()}
            onKeyDownCapture={e => { if (e.key === "Enter" || e.key === " ") block(e); }}>
            <UserDashboard onNavigate={needPlan}/>
          </div>
          )}
        </Layout>
        {pickerOpen && (
          <PlanWall reason={reason} starterUsed={Boolean(starter.pass)} onSignOut={leave}
            onOpenShared={hasShared ? () => navigate("/access") : undefined} onClose={closePicker}/>
        )}
        <DemoBar/>
      </div>
    );
  }

  // Paid, and an ID check is required before the vault opens, or the monthly
  // face check is more than 3 days overdue (client 12-19, item 2).
  if (!idGate.state) return null;
  if (identityGateBlocks(idGate.state)) {
    return <OnboardingIdentityGate state={idGate.state} onDone={() => void idGate.reload()} onSignOut={leave}/>;
  }

  const renderUserPage = () => {
    const nav = (p: string, tab?: string) => setUserPage(p as PageId, tab);
    if (hidden.has(userPage)) return <UserDashboard onNavigate={nav}/>;
    switch (userPage) {
      case "dashboard":           return <UserDashboard onNavigate={nav}/>;
      case "file-cabinet":        return <DigitalFileCabinet/>;
      case "family-friends":      return <FamilyFriends/>;
      // The "Legacy Vault Export" sidebar item was a duplicate of the export
      // button at the bottom of the sidebar (client 12-19, item 7).
      case "legacy-vault":        return <LegacyContinuationFee/>;
      case "final-wishes":        return <FinalWishes/>;
      case "wills-trusts":        return <WillsAndTrusts onNavigate={nav}/>;
      case "job-history":         return <JobHistory/>;
      case "daycare-info":        return <DaycareInfo/>;
      case "id-keeper":           return <IDKeeper/>;
      case "favorite-places":     return <FavoritePlaces/>;
      case "travel-planner":      return <TravelPlanner/>;
      case "kids-activities":     return <KidsActivities/>;
      case "warranties":          return <Warranties/>;
      case "medical-info":        return <MedicalInfo/>;
      case "financial-records":   return <FinancialRecords onNavigate={nav}/>;
      case "insurance-policies":  return <FinancialRecords key="insurance" insuranceOnly/>;
      case "receipts-expenses":   return <ReceiptsExpenses/>;
      case "personal-assets":     return <PersonalAssets/>;
      case "utilities":           return <Utilities/>;
      case "family-memories":     return <FamilyMemories/>;
      case "pet-records":         return <PetRecords/>;
      case "digital-diary":         return <DigitalDiary/>;
      case "messages-loved-ones":   return <MessagesToLovedOnes/>;
      case "vital-clone":           return <VitalClone/>;
      // Credentials are encrypted client-side, so the screen cannot render
      // anything readable until the passphrase has derived the key.
      case "password-manager":      return <VaultUnlock><PasswordManager/></VaultUnlock>;
      case "subscription-manager":   return <VaultUnlock><SubscriptionManager/></VaultUnlock>;
      case "legacy-continuation":    return <LegacyContinuationFee/>;
      case "disaster-recovery":      return <DisasterRecovery/>;
      case "contacts-legacy":    return <ContactsHub initialSection="legacy"/>;
      case "contacts-guardian":  return <ContactsHub initialSection="guardian"/>;
      // legacy-verification merged into contacts-legacy
      case "organize":            return <OrganizeHub onNavigate={nav}/>;
      case "calendar":            return <LifeCalendar onNavigate={nav}/>;
      case "storage-usage":       return <StorageUsage onNavigate={nav}/>;
      case "affiliate":           return <AffiliateProgram/>;
      case "white-glove":         return <WhiteGloveService/>;
      case "account-settings":    return <AccountSettings/>;
      case "fpd-ai":              return <AIAgent pageMode={true}/>;
      default:                    return <UserDashboard onNavigate={nav}/>;
    }
  };

  return (
    <div className="size-full" style={{ fontFamily:"var(--font-body)" }}>
      <Layout
        currentPage={userPage}
        onNavigate={setUserPage}
        onBack={goBack}
        onGoAdmin={isAdmin ? () => navigate("/admin/login") : undefined}
        onSignOut={() => { signOut(); navigate("/"); }}
        onOpenShared={hasShared ? () => navigate("/access") : undefined}
      >
        {user.planStatus === "past_due" && <PastDueBanner/>}
        <PeriodicCheckBanner state={idGate.state} onDone={() => void idGate.reload()}/>
        {user.plan === "starter" && starter.pass && !starterEnded && (
          <StarterPassBanner daysLeft={starterDaysLeft(starter.pass)} endsAt={starter.pass.endsAt} onChoose={() => setUserPage("storage-usage")}/>
        )}
        {MEMBER_AD_PLACEMENTS[userPage] && !hidden.has(userPage) && (
          <AdBanner key={`ad-${userPage}`} placement={MEMBER_AD_PLACEMENTS[userPage]!} className="px-4 md:px-8 pt-5"/>
        )}
        <ErrorBoundary key={userPage} label={userPage}>{renderUserPage()}</ErrorBoundary>
      </Layout>
      {/* Ask Carlos opens from the sidebar ("fpd-ai"), not a floating circle (client 12-19, item 28). */}
      <DemoBar/>
    </div>
  );
}

/* ── Admin login ─────────────────────────────────────────────────── */
function AdminLoginRoute() {
  const navigate = useNavigate();
  return (
    <div className="size-full">
      <AdminLogin
        onLogin={() => { setAdminAuthed(); navigate("/admin"); }}
        onBackToSite={() => navigate("/")}
      />
      <DemoBar/>
    </div>
  );
}

/* ── Admin portal (gated — redirects to /admin/login without a session) ── */
interface AdminMe {
  email: string; role: string; sessionTimeout: string | null;
  permissions: { module: string; canView: boolean }[] | null;
}
/* Which permission module(s) each admin screen needs (any one is enough).
   Mirrors the server's requireModulePermission gates in index.tsx. */
const ADMIN_PAGE_MODULES: Partial<Record<AdminPageId, string[]>> = {
  "admin-roles": ["admin_team"], "admin-settings": ["admin_team"],
  "admin-affiliate": ["affiliates"], "admin-partnership": ["partners"],
  "white-glove-admin": ["white_glove"], "id-verification": ["verification"],
  "identity-checks": ["verification", "legacy_management"],
  "payout-management": ["payouts"], "subscription-config": ["subscription"],
  "enterprise-api": ["enterprise_api"], "email-templates": ["email_templates"],
  "white-label": ["white_label"], "partner-onboarding-admin": ["white_label"],
  "continuation-fee-admin": ["continuation", "subscription"],
  "crypto-merchant": ["crypto"], "payment-processors": ["crypto"],
  "advertising": ["advertising"],
};
function canOpenAdminPage(me: AdminMe | null, page: AdminPageId): boolean {
  // Until /me answers (or if it failed) only the home screen is offered, so a
  // restricted role never sees the full sidebar flash up.
  if (!me) return page === "master-admin";
  if (me.permissions === null || me.role === "super_admin") return true;
  const needs = ADMIN_PAGE_MODULES[page];
  if (!needs) return true;   // Master Admin: its tabs show what the role can read
  return needs.some(m => me.permissions!.some(p => p.module === m && p.canView));
}

function AdminRoute() {
  const navigate = useNavigate();
  const [adminPage, setAdminPage] = useState<AdminPageId>("master-admin");
  const { session, loading: authLoading, twoFactorPending } = useAuth();

  // Who is signed in (role + module permissions, which decide the sidebar)
  // and System → Settings → Security → Session Timeout, applied to every admin.
  const authed = isAdminAuthed();
  const { data: me } = useAdminFetch(
    () => authed && !twoFactorPending
      ? adminApi.get<AdminMe>("/me")
      : Promise.resolve(null),
    [authed, twoFactorPending],
  );
  // The idle sign-out itself is IdleSignOut at the app root (15 minutes for
  // everyone); the admin portal swaps in its own configured limit while open.
  const setting = me?.sessionTimeout;
  const adminIdleMinutes = setting === "Never" ? Infinity : Number(setting) > 0 ? Number(setting) : null;
  useIdleLimit(authed ? adminIdleMinutes : null);

  if (!authed) return <Navigate to="/admin/login" replace/>;
  if (authLoading) return null;
  // Same gate as the member portal. AdminLogin only challenges native
  // (authenticator/SMS) factors, so an email-code admin, or a restored
  // session that still owes a second factor, is challenged here. The server
  // refuses /admin/* until it is passed (requireAdmin).
  if (session && twoFactorPending) {
    return <TwoFactorGate onCancelled={() => { supabase.auth.signOut(); clearAdminAuthed(); navigate("/admin/login"); }}/>;
  }

  const renderAdminPage = () => {
    // A screen this role can't open (e.g. a stale selection) falls back home.
    if (!canOpenAdminPage(me ?? null, adminPage)) return <MasterAdmin onNavigate={setAdminPage}/>;
    switch (adminPage) {
      case "master-admin":        return <MasterAdmin onNavigate={setAdminPage}/>;
      case "admin-affiliate":     return <AffiliateAdmin/>;
      case "admin-partnership":   return <PartnershipAdmin/>;
      // The manual ID Verification screen was removed: Didit does ID checks (client 12-19, item 20).
      case "id-verification":     return <IdentityCenter/>;
      case "identity-checks":     return <IdentityCenter/>;
      case "payout-management":   return <PayoutManagement/>;
      case "subscription-config": return <SubscriptionConfig/>;
      case "enterprise-api":      return <EnterpriseAPI/>;
      case "email-templates":     return <EmailTemplates/>;
      case "white-label":             return <WhiteLabelConfig/>;
      case "continuation-fee-admin":  return <ContinuationFeeAdmin view="config"/>;
      case "partner-onboarding-admin":  return <PartnerOnboardingAdmin/>;
      case "white-glove-admin":         return <WhiteGloveAdmin/>;
      case "crypto-merchant":           return <CryptoMerchant/>;
      case "admin-roles":               return <AdminRoles/>;
      case "admin-settings":            return <AdminSettings onNavigate={setAdminPage}/>;
      case "payment-processors":        return <PaymentProcessors/>;
      case "advertising":               return <Advertising/>;
      default:                          return <MasterAdmin onNavigate={setAdminPage}/>;
    }
  };

  return (
    <div className="size-full" style={{ fontFamily:"var(--font-body)" }}>
      <AdminLayout
        currentPage={adminPage}
        onNavigate={setAdminPage}
        canOpen={page => canOpenAdminPage(me ?? null, page)}
        onSignOut={() => { supabase.auth.signOut(); clearAdminAuthed(); navigate("/"); }}
      >
        {renderAdminPage()}
      </AdminLayout>
      <DemoBar/>
    </div>
  );
}

/* ── Partner onboarding (public standalone page) ── */
function PartnerRoute() {
  // System → Settings → Feature Flags → Partner Portal.
  const platform = usePlatform();
  if (platform.ready && !platform.flags.partnerPortal) return <Navigate to="/" replace/>;
  return (
    <div className="size-full overflow-y-auto">
      <PartnerOnboarding />
      <DemoBar/>
    </div>
  );
}

/* ── Partner Portal sign-in (client fix list 2026-12-16, item 4) ──
   The login a business gets by email (a temporary password the first time).
   No sign-up link: partner logins are made by the server, never by hand. */
function PartnerLoginRoute() {
  const navigate = useNavigate();
  const { session, loading, twoFactorPending } = useAuth();
  const platform = usePlatform();
  // Already signed in: only a partner goes on to the dashboard. Someone signed
  // in as a member or admin in this browser (client 12-19, item 18: the welcome
  // email's button then showed them the member side) stays on the partner
  // sign-in, with a note and a sign-out button.
  const [isPartner, setIsPartner] = useState<boolean | null>(null);
  useEffect(() => {
    if (!session) { setIsPartner(null); return; }
    if (isPartnerOnly(session.user)) { setIsPartner(true); return; }
    let alive = true;
    setIsPartner(null);
    // If the check fails, /partner shows its own error rather than the sign-up.
    partnerApi.load().then(d => { if (alive) setIsPartner(!!d.partner); }, () => { if (alive) setIsPartner(true); });
    return () => { alive = false; };
  }, [session]);
  if (platform.ready && !platform.flags.partnerPortal) return <Navigate to="/" replace/>;
  if (loading) return null;
  if (session && twoFactorPending) return <TwoFactorGate onCancelled={() => navigate("/partner/login")}/>;
  if (session && isPartner === null) return null;
  if (session && isPartner) return <Navigate to="/partner" replace/>;
  return (
    <div className="size-full overflow-y-auto">
      <UserLogin variant="partner" onLogin={() => navigate("/partner")} onBackToSite={() => navigate("/")}
        onApplyPartner={() => navigate("/partner")}
        signedInAs={session ? (session.user.email ?? "another account") : undefined}
        onSignOutOther={async () => { await signOut(); }}/>
    </div>
  );
}

/* ── White label reseller application (public standalone page — no existing account needed) ── */
function WhiteLabelOnboardRoute() {
  const platform = usePlatform();
  if (platform.ready && !platform.flags.partnerPortal) return <Navigate to="/" replace/>;
  return (
    <div className="size-full overflow-y-auto">
      <WhiteLabelOnboarding />
      <DemoBar/>
    </div>
  );
}

/* ── Concierge staff login ── */
function ConciergeLoginRoute() {
  const navigate = useNavigate();
  return (
    <div className="size-full">
      <ConciergeLogin
        onLogin={() => navigate("/concierge")}
        onBackToSite={() => navigate("/")}
      />
      <DemoBar/>
    </div>
  );
}

/* ── Concierge staff portal (gated — redirects to /concierge/login without a session) ── */
function ConciergeRoute() {
  const navigate = useNavigate();
  const { session, loading, twoFactorPending } = useAuth();
  const [employee, setEmployee] = useState<ConciergeEmployee | null | undefined>(undefined);
  // Admin → Settings → Feature flags → White Glove Concierge. The server
  // refuses every /concierge call while it's off; say why here.
  const platform = usePlatform();

  // The roster row is the authorization check: a valid Supabase session proves
  // who you are, not that you are concierge staff. RLS returns nothing for a
  // customer session, so this is a real gate rather than a UI convenience.
  useEffect(() => {
    if (!session) { setEmployee(null); return; }
    let cancelled = false;
    getMyConciergeProfile()
      .then(emp => { if (!cancelled) setEmployee(emp); })
      .catch(() => { if (!cancelled) setEmployee(null); });
    return () => { cancelled = true; };
  }, [session]);

  if (loading || employee === undefined) return null;
  if (!session) return <Navigate to="/concierge/login" replace/>;
  if (twoFactorPending) return <TwoFactorGate onCancelled={() => navigate("/concierge/login")}/>;
  if (!employee || employee.status === "suspended") return <Navigate to="/concierge/login" replace/>;
  if (platform.ready && !platform.flags.whiteGloveConcierge) {
    return (
      <div className="size-full flex items-center justify-center px-6" style={{ background:"#070A12", color:"#C7D0E3", fontFamily:"var(--font-body)" }}>
        <div style={{ maxWidth:440, textAlign:"center" }}>
          <h1 style={{ fontFamily:"var(--font-display)", fontSize:26, color:"#EFF2F9", marginBottom:10 }}>The Concierge Portal is switched off</h1>
          <p style={{ fontSize:16, lineHeight:1.6 }}>White Glove is turned off in the admin settings right now. Your clients and notes are kept; the portal opens again when it's turned back on.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="size-full">
      <ConciergePortal
        employee={employee}
        onSignOut={() => { clearConciergeEmployeeId(); signOut(); navigate("/concierge/login"); }}
      />
      <DemoBar/>
    </div>
  );
}

/* ── White Glove client document submission (token-based, no login) ── */
/* ── Admin invitation — public, opened from the link in an invite email ── */
function AdminInviteRoute() {
  const navigate = useNavigate();
  const params = new URLSearchParams(window.location.search);
  return <AdminInviteAccept id={params.get("id") ?? ""} token={params.get("token") ?? ""} onSignIn={() => navigate("/admin/login")}/>;
}

/* ── Legacy Claim Portal — public, opened from the link an admin issues ── */
function LegacyClaimRoute() {
  const { token } = useParams();
  if (!token) return <Navigate to="/" replace/>;
  return (
    <div className="size-full overflow-y-auto">
      <LegacyClaimSubmit token={token}/>
    </div>
  );
}

/* A delivered Message to Loved Ones (migration 050). No account needed. */
function LovedOneMessageRoute() {
  const { token } = useParams();
  if (!token) return <Navigate to="/" replace/>;
  return <div className="size-full overflow-y-auto"><LovedOneMessagePage token={token}/></div>;
}

/* White Glove authorization, signed from the emailed link (migration 051). */
function WaiverRoute() {
  const { token } = useParams();
  if (!token) return <Navigate to="/" replace/>;
  return <div className="size-full overflow-y-auto"><WaiverPublicPage token={token}/></div>;
}

function VaultResetRoute() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { session, loading, twoFactorPending } = useAuth();
  const { user } = useDemo();
  if (!token) return <Navigate to="/" replace/>;
  if (loading) return null;
  // Same gates as UserRoute: a session still owing its second factor must pass
  // it first, and a frozen or suspended account gets the dashboard's notice.
  if (session && twoFactorPending) return <TwoFactorGate onCancelled={() => navigate("/login")}/>;
  if (session && (user.deceasedAt || user.suspended)) return <Navigate to="/dashboard" replace/>;
  return (
    <div className="size-full overflow-y-auto">
      <VaultResetPage token={token}/>
    </div>
  );
}

/* "Forgot password?" email lands here. Deliberately outside the 2FA gate:
   the page runs the native challenge itself before allowing the change. */
function ResetPasswordRoute() {
  const navigate = useNavigate();
  return (
    <div className="size-full overflow-y-auto">
      <ResetPasswordPage onDone={() => navigate("/dashboard")} onBackToLogin={() => navigate("/login")}/>
    </div>
  );
}

/* ── Contacts (migration 046) ─────────────────────────────────────── */
/* The emailed Legacy/Guardian invite. Signed out is fine — the page offers
   sign in or sign up and comes back. Same gates as VaultResetRoute. */
function ContactAcceptRoute() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { session, loading, twoFactorPending } = useAuth();
  const { user } = useDemo();
  if (!token) return <Navigate to="/" replace/>;
  if (loading) return null;
  if (session && twoFactorPending) return <TwoFactorGate onCancelled={() => navigate("/login")}/>;
  if (session && (user.deceasedAt || user.suspended)) return <Navigate to="/dashboard" replace/>;
  return (
    <div className="size-full overflow-y-auto">
      <ContactAcceptPage token={token}/>
    </div>
  );
}

/* Back from a bank's own sign-in page (Plaid OAuth). Needs the member's
   session, like the dashboard; otherwise the Link session can't finish. */
function PlaidOAuthRoute() {
  const navigate = useNavigate();
  const { session, loading, twoFactorPending } = useAuth();
  if (loading) return null;
  if (!session || twoFactorPending) return <Navigate to="/dashboard?page=financial-records" replace/>;
  return <div className="size-full overflow-y-auto"><PlaidOAuthReturn onFinished={to => navigate(to, { replace: true })}/></div>;
}

/* Back from Didit's hosted ID + selfie page. Public on purpose: people often
   finish on their phone (Didit's QR code), where they may not be signed in;
   the page then just says to go back to the first device. */
function VerifyReturnRoute() {
  const navigate = useNavigate();
  const onFinished = useCallback((to: string) => navigate(to, { replace: true }), [navigate]);
  return <div className="size-full overflow-y-auto"><VerifyReturn onFinished={onFinished}/></div>;
}

/* "Shared with me". Not behind the contact's own plan: a contact never has to
   pay to see what was left for them. */
function AccessRoute() {
  const navigate = useNavigate();
  const { session, loading, twoFactorPending } = useAuth();
  const { user } = useDemo();
  if (loading) return null;
  if (!session) return <Navigate to={`/login?next=${encodeURIComponent("/access")}`} replace/>;
  if (twoFactorPending) return <TwoFactorGate onCancelled={() => navigate("/login")}/>;
  if (user.deceasedAt || user.suspended) return <Navigate to="/dashboard" replace/>;
  return (
    <div className="size-full overflow-y-auto">
      <AccessPortal/>
    </div>
  );
}

function AppShell() {
  return (
    <Routes>
      <Route path="/" element={<LandingRoute/>}/>
      <Route path="/login" element={<UserLoginRoute/>}/>
      <Route path="/signup" element={<UserSignupRoute/>}/>
      <Route path="/r/:code" element={<Navigate to="/" replace/>}/>
      <Route path="/dashboard" element={<UserRoute/>}/>
      <Route path="/admin/login" element={<AdminLoginRoute/>}/>
      <Route path="/admin/accept" element={<AdminInviteRoute/>}/>
      <Route path="/admin" element={<AdminRoute/>}/>
      <Route path="/partner" element={<PartnerRoute/>}/>
      <Route path="/partner/login" element={<PartnerLoginRoute/>}/>
      <Route path="/partner/onboard" element={<WhiteLabelOnboardRoute/>}/>
      <Route path="/concierge/login" element={<ConciergeLoginRoute/>}/>
      <Route path="/concierge" element={<ConciergeRoute/>}/>
      <Route path="/legacy-claim/:token" element={<LegacyClaimRoute/>}/>
      <Route path="/vault-reset/:token" element={<VaultResetRoute/>}/>
      <Route path="/reset-password" element={<ResetPasswordRoute/>}/>
      <Route path="/message/:token" element={<LovedOneMessageRoute/>}/>
      <Route path="/waiver/:token" element={<WaiverRoute/>}/>
      <Route path="/contact-accept/:token" element={<ContactAcceptRoute/>}/>
      <Route path="/access" element={<AccessRoute/>}/>
      <Route path="/plaid-oauth" element={<PlaidOAuthRoute/>}/>
      <Route path="/verify/return" element={<VerifyReturnRoute/>}/>
      <Route path="/card-saved" element={<CardSavedPage/>}/>
      {/* Terms, Privacy, Refund & Cancellation, Security & Trust. Public. */}
      {LEGAL_DOCS.map(doc => (
        <Route key={doc.path} path={doc.path} element={<div className="size-full overflow-y-auto"><LegalPage doc={doc}/></div>}/>
      ))}
      <Route path="*" element={<Navigate to="/" replace/>}/>
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WLPackagesProvider>
        <WhiteLabelProvider>
          <WLEntitlementProvider>
          <DemoProvider>
            <BrowserRouter>
              <Toaster position="bottom-right" toastOptions={{ style: TOASTER_STYLE }} theme="dark"/>
              {/* Signs out after 15 minutes without activity, on every signed-in page. */}
              <IdleSignOut/>
              <FloatingLanguage/>
              <AccountLanguage/>
              <AppShell/>
            </BrowserRouter>
          </DemoProvider>
          </WLEntitlementProvider>
        </WhiteLabelProvider>
      </WLPackagesProvider>
    </AuthProvider>
  );
}
