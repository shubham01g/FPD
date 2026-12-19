import { Hono } from "npm:hono";
import type { Context, Next } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import { isOurOrigin } from "./lib/origins.ts";

import { requireAdmin } from "./middleware/adminAuth.ts";
import { requireSecondFactor, requireSecondFactorForWrites, requireUser } from "./middleware/userAuth.ts";
import { auditLog } from "./middleware/auditLog.ts";
import { requireAnyModulePermission, requireModulePermission } from "./middleware/modulePermission.ts";
import { readPlatformSection } from "./lib/platformSettings.ts";
import { ipAllowlist } from "./middleware/ipAllowlist.ts";

import analytics from "./routes/analytics.ts";
import users from "./routes/users.ts";
import verification from "./routes/verification.ts";
import audit from "./routes/audit.ts";
import reports from "./routes/reports.ts";
import adminCompliance from "./routes/adminCompliance.ts";
import affiliates from "./routes/affiliates.ts";
import partnerships from "./routes/partnerships.ts";
import payouts from "./routes/payouts.ts";
import subscriptions from "./routes/subscriptions.ts";
import pricing from "./routes/pricing.ts";
import emailTemplates from "./routes/emailTemplates.ts";
import whiteLabel from "./routes/whiteLabel.ts";
import legacy from "./routes/legacy.ts";
import enterpriseApi from "./routes/enterpriseApi.ts";
import cryptoConfig from "./routes/cryptoConfig.ts";
import adminAccounts from "./routes/adminAccounts.ts";
import notifications from "./routes/notifications.ts";
import concierge from "./routes/concierge.ts";
import whiteGlove from "./routes/whiteGlove.ts";
import { wlEntitlements, drState } from "./routes/entitlements.ts";
import publicRoutes from "./routes/public.ts";
import twoFactor from "./routes/twoFactor.ts";
import settings from "./routes/settings.ts";
import billing from "./routes/billing.ts";
import contacts from "./routes/contacts.ts";
import adminBilling from "./routes/adminBilling.ts";
import internal from "./routes/internal.ts";
import adminUserBilling from "./routes/adminUserBilling.ts";
import adminBillingTest from "./routes/adminBillingTest.ts";
import affiliateJoin from "./routes/affiliateJoin.ts";
import vaultReset from "./routes/vaultReset.ts";
import contactAccess from "./routes/contactAccess.ts";
import password from "./routes/password.ts";
import secretVault from "./routes/secretVault.ts";
import receiptsRoute from "./routes/receipts.ts";
import conciergePortal from "./routes/conciergePortal.ts";
import partnerAccount from "./routes/partnerAccount.ts";
import partnerPublic from "./routes/partnerPublic.ts";
import payoutAccount from "./routes/payoutAccount.ts";
import vitalCloneHandoff from "./routes/vitalCloneHandoff.ts";
import legalConsent from "./routes/legalConsent.ts";
import plaidRoute from "./routes/plaid.ts";
import identityRoute from "./routes/identity.ts";
import adminIdentity from "./routes/adminIdentity.ts";
import adminSystemHealth from "./routes/adminSystemHealth.ts";
import adminAdvertising from "./routes/adminAdvertising.ts";
import sponsors from "./routes/sponsors.ts";

const app = new Hono();
// Supabase hands the function the full path INCLUDING the function's own name,
// so a request to /functions/v1/server/make-server-b5ad85e0/health arrives here
// as /server/make-server-b5ad85e0/health. The prefix must match the deployed
// function name or every route 404s. The same code is also deployed as
// "server-billing" while Stripe billing is proven in test mode (see
// GO_LIVE_CHECKLIST.md), so every route is mounted under both names.
const FUNCTION_NAMES = ["server", "server-billing"];
const api = new Hono();

// Request logger. Several public links carry their secret in the URL (claim
// links, admin invites, vault-reset and contact-invite tokens), and function
// logs are readable by anyone with dashboard access, so those path segments
// and every query string are blanked before the line is written.
const SECRET_SEGMENTS = /(\/(?:legacy-claim|admin-invite|reset|invite|accept|message|waiver)\/)[^/?\s]+/g;
function redactLogLine(line: string): string {
  return line.replace(SECRET_SEGMENTS, "$1[redacted]").replace(/\?[^\s]*/g, "?[redacted]");
}
app.use("*", logger((line: string, ...rest: string[]) => console.log(redactLogLine(line), ...rest)));

// CORS: only our own sites (lib/origins.ts). Server-to-server callers
// (the Stripe webhook, the cron job) send no Origin and are unaffected.
app.use(
  "/*",
  cors({
    origin: (origin) => (isOurOrigin(origin) ? origin : null),
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

// Health check endpoint
api.get("/health", (c) => {
  return c.json({ status: "ok" });
});

// Every /admin/* route requires a valid admin session (requireAdmin), has its
// mutating requests written to audit_logs automatically (auditLog), and is
// gated per-module against AdminRoles.tsx's permission matrix
// (requireModulePermission) — a restricted admin gets the same 403 from the
// API directly as they would from a hidden UI button.
const admin = new Hono();
admin.use("*", requireAdmin);
// System → Settings → Security → IP Allowlist (no-op while the list is empty).
admin.use("*", ipAllowlist);
admin.use("*", auditLog);

// Each module's gate is registered on this parent router, before the module
// is mounted. It has to be here and not on the module's own router: those
// routers already hold their handlers by the time this file runs, and a
// middleware added after a handler never runs for it — which left every
// role able to call every admin route.
// GET /admin/me — who is signed in and what they may open (the portal hides
// screens from it), plus the idle timeout every admin is held to.
admin.get("/me", async (c) => {
  const me = c.get("admin") as { email: string; role: string; permissions: unknown[] | null };
  const security = await readPlatformSection("security").catch(() => null) as { sessionTimeout?: string } | null;
  return c.json({
    email: me.email, role: me.role, permissions: me.permissions, sessionTimeout: security?.sessionTimeout ?? null,
    // True while "Enforce 2FA" is on and this admin has no factor: every
    // other /admin route refuses them (middleware/adminAuth.ts).
    twoFactorEnrollmentRequired: c.get("twoFactorEnrollmentRequired") === true,
  });
});

// Analytics: the Overview, Revenue and Storage permissions each open their
// own part; "analytics" opens all of it.
admin.use("/analytics/overview", requireAnyModulePermission(["analytics", "overview"]));
admin.use("/analytics/revenue-trend", requireAnyModulePermission(["analytics", "revenue"]));
admin.use("/analytics/payments", requireAnyModulePermission(["analytics", "revenue"]));
admin.use("/analytics/storage", requireAnyModulePermission(["analytics", "storage"]));
admin.use("/analytics/demographics", requireModulePermission("analytics"));
admin.use("/analytics/engagement", requireModulePermission("analytics"));
// Churn, growth vs churn, retention, vault completion and the health tiles:
// the Overview tab shows growth vs churn and the churn KPI too.
admin.use("/analytics/health", requireAnyModulePermission(["analytics", "overview"]));
admin.use("/users", requireModulePermission("users"));
admin.use("/users/*", requireModulePermission("users"));
admin.use("/verification", requireModulePermission("verification"));
admin.use("/verification/*", requireModulePermission("verification"));
admin.use("/audit", requireModulePermission("audit"));
admin.use("/audit/*", requireModulePermission("audit"));
// Compliance & Consents (the consent evidence records) sits with the audit log.
admin.use("/compliance", requireModulePermission("audit"));
admin.use("/compliance/*", requireModulePermission("audit"));
// Reports & Downloads sources (routes/reports.ts): each report needs the
// permission of the data it exports. The download history is every admin's.
admin.use("/reports/churn", requireAnyModulePermission(["users", "analytics", "revenue"]));
admin.use("/reports/storage-alerts", requireAnyModulePermission(["users", "analytics", "storage"]));
admin.use("/reports/emails", requireModulePermission("users"));
admin.use("/reports/white-glove-billing", requireAnyModulePermission(["white_glove", "analytics", "revenue"]));
admin.use("/reports/push", requireModulePermission("notifications"));
admin.use("/reports/user-export/*", requireModulePermission("users"));
admin.use("/affiliates", requireModulePermission("affiliates"));
admin.use("/affiliates/*", requireModulePermission("affiliates"));
admin.use("/partnerships", requireModulePermission("partners"));
admin.use("/partnerships/*", requireModulePermission("partners"));
admin.use("/payouts", requireModulePermission("payouts"));
admin.use("/payouts/*", requireModulePermission("payouts"));
admin.use("/subscriptions", requireModulePermission("continuation"));
admin.use("/subscriptions/*", requireModulePermission("continuation"));
admin.use("/pricing", requireModulePermission("subscription"));
admin.use("/pricing/*", requireModulePermission("subscription"));
// Stripe setup (catalog sync, portal, webhook check) sits with plan pricing.
admin.use("/billing", requireModulePermission("subscription"));
admin.use("/billing/*", requireModulePermission("subscription"));
// One account's billing: viewing it is user management; refunds, comps and
// plan changes move money, so they need Subscription Config edit rights.
const userBillingGate = (c: Context, next: Next) =>
  (c.req.method === "GET" ? requireModulePermission("users") : requireModulePermission("subscription"))(c, next);
admin.use("/user-billing", userBillingGate);
admin.use("/user-billing/*", userBillingGate);
admin.use("/email-templates", requireModulePermission("email_templates"));
admin.use("/email-templates/*", requireModulePermission("email_templates"));
admin.use("/white-label", requireModulePermission("white_label"));
admin.use("/white-label/*", requireModulePermission("white_label"));
admin.use("/legacy", requireModulePermission("legacy_management"));
admin.use("/legacy/*", requireModulePermission("legacy_management"));
admin.use("/enterprise-api", requireModulePermission("enterprise_api"));
admin.use("/enterprise-api/*", requireModulePermission("enterprise_api"));
admin.use("/crypto", requireModulePermission("crypto"));
admin.use("/crypto/*", requireModulePermission("crypto"));
admin.use("/admin-accounts", requireModulePermission("admin_team"));
admin.use("/admin-accounts/*", requireModulePermission("admin_team"));
// Platform settings sit with admin-team management: the same people own both.
admin.use("/settings", requireModulePermission("admin_team"));
admin.use("/settings/*", requireModulePermission("admin_team"));
admin.use("/notifications", requireModulePermission("notifications"));
admin.use("/notifications/*", requireModulePermission("notifications"));
admin.use("/concierge", requireModulePermission("white_glove"));
admin.use("/concierge/*", requireModulePermission("white_glove"));
admin.use("/white-glove", requireModulePermission("white_glove"));
admin.use("/white-glove/*", requireModulePermission("white_glove"));
// Entitlement writes are the only way to unlock a paid add-on, so they sit
// behind the same module gates as the features they unlock: the WL Studio
// paywall under white_label, the per-user emergency bypass under users.
admin.use("/wl-entitlements", requireModulePermission("white_label"));
admin.use("/wl-entitlements/*", requireModulePermission("white_label"));
// Viewing bypass state is user management; opening or closing a 48-hour
// emergency vault bypass needs Legacy Management edit rights.
const drGate = (c: Context, next: Next) =>
  (c.req.method === "GET" ? requireModulePermission("users") : requireModulePermission("legacy_management"))(c, next);
admin.use("/disaster-recovery", drGate);
admin.use("/disaster-recovery/*", drGate);
// Didit identity checks (routes/adminIdentity.ts): the ID Verification team and
// the Legacy Management admins who grant Emergency Recovery both review them.
admin.use("/identity", requireAnyModulePermission(["verification", "legacy_management"]));
admin.use("/identity/*", requireAnyModulePermission(["verification", "legacy_management"]));
// System Health: every admin may look; changes need Admin Team or Audit access.
const healthGate = (c: Context, next: Next) =>
  c.req.method === "GET" ? next() : requireAnyModulePermission(["admin_team", "audit"])(c, next);
admin.use("/system-health", healthGate);
admin.use("/system-health/*", healthGate);

// Advertising (client 12-19, item 33). "sponsors" because ad blockers stop
// addresses with "advertising" in them (routes/sponsors.ts).
admin.use("/sponsors", requireModulePermission("advertising"));
admin.use("/sponsors/*", requireModulePermission("advertising"));

admin.route("/analytics", analytics);
admin.route("/users", users);
admin.route("/verification", verification);
admin.route("/audit", audit);
admin.route("/reports", reports);
admin.route("/compliance", adminCompliance);
admin.route("/affiliates", affiliates);
admin.route("/partnerships", partnerships);
admin.route("/payouts", payouts);
admin.route("/subscriptions", subscriptions);
admin.route("/pricing", pricing);
// Test-mode helpers for proving billing (404 with a live key).
admin.route("/billing/test", adminBillingTest);
admin.route("/billing", adminBilling);
admin.route("/user-billing", adminUserBilling);
admin.route("/email-templates", emailTemplates);
admin.route("/white-label", whiteLabel);
admin.route("/legacy", legacy);
admin.route("/enterprise-api", enterpriseApi);
admin.route("/crypto", cryptoConfig);
admin.route("/admin-accounts", adminAccounts);
admin.route("/settings", settings);
admin.route("/notifications", notifications);
admin.route("/concierge", concierge);
admin.route("/white-glove", whiteGlove);
admin.route("/wl-entitlements", wlEntitlements);
admin.route("/disaster-recovery", drState);
admin.route("/identity", adminIdentity);
admin.route("/system-health", adminSystemHealth);
admin.route("/sponsors", adminAdvertising);

api.route("/admin", admin);

// Routes a signed-in customer calls about their own account. Same JWT check as
// /admin/* minus the is_admin requirement, and no module permission matrix —
// a user is always allowed to manage their own security settings.
const account = new Hono();
account.use("*", requireUser);
// Second factor on everything sensitive. Not on /2fa (that is how a session
// passes it); /password and /secret-vault already check it themselves.
// Reading another owner's vault, emailing documents out and resetting the
// vault need it for reads too; billing and contact invites for any change.
// Signing into Vital Clone hands over the account, so it needs it as well.
for (const path of ["/receipts", "/receipts/*", "/vault", "/vault/*", "/access", "/access/*", "/vital-clone", "/vital-clone/*", "/plaid", "/plaid/*"]) {
  account.use(path, requireSecondFactor);
}
for (const path of ["/billing", "/billing/*", "/contacts", "/contacts/*", "/partner", "/partner/*", "/affiliate", "/affiliate/*", "/legal", "/legal/*", "/payouts", "/payouts/*"]) {
  account.use(path, requireSecondFactorForWrites);
}
account.route("/2fa", twoFactor);
account.route("/password", password);
account.route("/secret-vault", secretVault);
account.route("/receipts", receiptsRoute);
account.route("/partner", partnerAccount);
account.route("/vital-clone", vitalCloneHandoff); // /status, /consent, /handoff
account.route("/legal", legalConsent); // onboarding clickwrap: /status, /consent
account.route("/plaid", plaidRoute); // optional bank connections (Plaid): see routes/plaid.ts
// Didit ID + face checks: /session, /status. No 2FA gate on purpose (routes/identity.ts).
account.route("/identity", identityRoute);
account.route("/billing", billing);
account.route("/contacts", contacts);
account.route("/affiliate", affiliateJoin);
// Stripe Connect bank details for affiliates and partners (routes/payoutAccount.ts).
account.route("/payouts", payoutAccount);
account.route("/vault", vaultReset);
// The Access Portal: a Legacy/Guardian Contact reading what they were given.
account.route("/access", contactAccess);
api.route("/account", account);

// Public, unauthenticated data for the customer-facing app.
// Partner Program onboarding without a sign-in (routes/partnerPublic.ts).
api.route("/public/partner", partnerPublic);
api.route("/public/sponsors", sponsors);
api.route("/public", publicRoutes);

// Scheduled jobs (pg_cron), authenticated by CRON_SECRET.
api.route("/internal", internal);
api.route("/concierge", conciergePortal);

for (const name of FUNCTION_NAMES) app.route(`/${name}/make-server-b5ad85e0`, api);

Deno.serve(app.fetch);
