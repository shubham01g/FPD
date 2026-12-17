/* The plan list every screen shows, from subscription_plans (/public/plans).
   The fallback below only keeps the screens usable if that call fails — it is
   never used to charge anything (checkout prices come from the server).
   Only plans that are sold are listed: there is no free plan (migration 059;
   Starter is sold again at $1.99 since 060, and since 2026-12-04 it is a
   one-time $1.99 for 14 days: passDays), and the hidden 'none' row (an
   account that hasn't bought a plan) never appears. */
import { useEffect, useState } from "react";
import { publicApi } from "../services/publicApi";
import { supabase } from "../services/supabase";

export interface Plan {
  id: string; name: string; priceMonthly: number; priceAnnual: number;
  storageGb: number; maxContacts: number; overageRate: number; billable: boolean;
  /** Set for a plan paid once for this many days (Starter: 14); null for a monthly/yearly plan. */
  passDays: number | null;
}

interface DBPlan {
  id: string; name: string; price_monthly: number | string; price_annual: number | string;
  storage_gb: number; max_contacts: number; overage_rate: number | string; billable?: boolean;
  pass_days?: number | null;
}

export const FALLBACK_PLANS: Plan[] = [
  { id: "starter",        name: "Starter",        priceMonthly: 1.99,   priceAnnual: 1.99,    storageGb: 1,    maxContacts: 1,  overageRate: 0,    billable: true, passDays: 14 },
  { id: "foundation",     name: "Foundation",     priceMonthly: 9.99,   priceAnnual: 95.90,   storageGb: 50,   maxContacts: 3,  overageRate: 0.40, billable: true, passDays: null },
  { id: "family_archive", name: "Legacy Archive", priceMonthly: 24.99,  priceAnnual: 239.90,  storageGb: 250,  maxContacts: -1, overageRate: 0.40, billable: true, passDays: null },
  { id: "legacy_pro",     name: "Legacy Pro",     priceMonthly: 49.99,  priceAnnual: 479.90,  storageGb: 500,  maxContacts: -1, overageRate: 0.40, billable: true, passDays: null },
  { id: "legacy_vault",   name: "Legacy Vault",   priceMonthly: 129.99, priceAnnual: 1247.90, storageGb: 1024, maxContacts: -1, overageRate: 0.40, billable: true, passDays: null },
];

export function toPlan(p: DBPlan): Plan {
  return {
    id: p.id, name: p.name, priceMonthly: Number(p.price_monthly), priceAnnual: Number(p.price_annual),
    storageGb: p.storage_gb, maxContacts: p.max_contacts, overageRate: Number(p.overage_rate),
    billable: p.billable ?? p.id !== "none",
    passDays: p.pass_days ?? null,
  };
}

let cache: Plan[] | null = null;
let inflight: Promise<Plan[]> | null = null;

/** The catalog as last loaded (the fallback until the first load lands). */
export function cachedPlans(): Plan[] {
  return cache ?? FALLBACK_PLANS;
}

export function loadPlans(): Promise<Plan[]> {
  if (cache) return Promise.resolve(cache);
  inflight ??= publicApi.get<{ plans: DBPlan[] }>("/plans")
    .then(r => {
      const sold = (r.plans ?? []).map(toPlan).filter(p => p.billable && p.priceMonthly > 0);
      return (cache = sold.length ? sold : FALLBACK_PLANS);
    })
    .catch(() => FALLBACK_PLANS)
    .finally(() => { inflight = null; });
  return inflight;
}

export function usePlans(): Plan[] {
  const [plans, setPlans] = useState<Plan[]>(cache ?? FALLBACK_PLANS);
  useEffect(() => { let alive = true; void loadPlans().then(p => { if (alive) setPlans(p); }); return () => { alive = false; }; }, []);
  return plans;
}

/* What each plan includes, as listed in every plan card — the public pricing
 * page and the in-portal plan picker both read it. Marketing copy, not
 * admin-editable data: keyed by subscription_plans.id. */
const CORE_FEATURES = ["Document Vault", "Encrypted Documents", "Media Uploads", "Photos and Videos", "Legacy Messaging", "Text, Video & Voice Messages", "Calendar Reminders", "Access Control", "Advanced Security"];
const UNLIMITED = ["Legacy Storage", "Unlimited Legacy Contacts", "Unlimited Guardian Contacts", ...CORE_FEATURES, "Priority Support", "Email Support"];
export const PLAN_FEATURES: Record<string, string[]> = {
  starter: ["Legacy Storage", "Legacy Contact", "Guardian Contact", ...CORE_FEATURES, "Email Support"],
  foundation: ["Legacy Storage", "Legacy Contacts", "Guardian Contacts", ...CORE_FEATURES, "Email Support"],
  family_archive: UNLIMITED,
  legacy_pro: UNLIMITED,
  legacy_vault: UNLIMITED,
};

export function formatStorage(gb: number): string {
  return gb >= 1024 ? `${+(gb / 1024).toFixed(1)} TB` : `${gb} GB`;
}

export function formatPrice(usd: number): string {
  return Number.isInteger(usd) ? `$${usd}` : `$${usd.toFixed(2)}`;
}

/** The annual price as a saving against twelve months. */
export function annualSavingPct(plan: Plan): number {
  const full = plan.priceMonthly * 12;
  return full > 0 ? Math.round((1 - plan.priceAnnual / full) * 100) : 0;
}

/* The account's Starter pass ($1.99 once, 14 days; migration 20261204120001).
   Read straight from starter_passes (own row only, RLS). null = never bought. */
export interface StarterPass { days: number; startedAt: string; endsAt: string; refunded: boolean; }

export function starterPassEnded(pass: StarterPass | null | undefined, now = Date.now()): boolean {
  return Boolean(pass && (pass.refunded || new Date(pass.endsAt).getTime() <= now));
}

/** Whole days left, rounded up (0 once it has ended). */
export function starterDaysLeft(pass: StarterPass, now = Date.now()): number {
  return Math.max(0, Math.ceil((new Date(pass.endsAt).getTime() - now) / 86_400_000));
}

/** refreshKey: re-read when it changes (pass the account's plan, so the pass
 *  shows up as soon as the webhook moves the account onto Starter). */
export function useStarterPass(userId: string | null | undefined, refreshKey?: string): { pass: StarterPass | null; loaded: boolean } {
  // Remember whose pass was read, so a new sign-in never reuses the last answer.
  const [state, setState] = useState<{ pass: StarterPass | null; forUser: string | null }>({ pass: null, forUser: null });
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    const load = () => void supabase.from("starter_passes").select("days, started_at, ends_at, refunded_at").eq("user_id", userId).maybeSingle()
      .then(({ data }) => {
        if (!alive) return;
        setState({ forUser: userId, pass: data ? { days: data.days, startedAt: data.started_at, endsAt: data.ends_at, refunded: Boolean(data.refunded_at) } : null });
      }, () => { if (alive) setState({ pass: null, forUser: userId }); });
    load();
    window.addEventListener("fpd:billing-changed", load);
    return () => { alive = false; window.removeEventListener("fpd:billing-changed", load); };
  }, [userId, refreshKey]);
  const loaded = !userId || state.forUser === userId;
  return { pass: loaded && userId ? state.pass : null, loaded };
}

/* Add-on and one-time prices (billing_products; active rows are public). */
export interface Product { slug: string; name: string; kind: "one_time" | "recurring"; interval: "month" | "year" | null; amountCents: number; }

const FALLBACK_PRODUCTS: Product[] = [
  { slug: "dr_addon_month",   name: "Disaster Recovery Protection", kind: "recurring", interval: "month", amountCents: 499 },
  { slug: "dr_addon_year",    name: "Disaster Recovery Protection", kind: "recurring", interval: "year",  amountCents: 4788 },
  { slug: "continuation_fee", name: "Legacy Continuation Fee",      kind: "one_time",  interval: null,    amountCents: 19900 },
  { slug: "wg_setup",         name: "White Glove Setup",            kind: "one_time",  interval: null,    amountCents: 9900 },
  { slug: "wg_session_block", name: "White Glove Session (30 min)", kind: "one_time",  interval: null,    amountCents: 2500 },
];

export function useProducts(): Record<string, Product> {
  const [rows, setRows] = useState<Product[]>(FALLBACK_PRODUCTS);
  useEffect(() => {
    let alive = true;
    void supabase.from("billing_products").select("slug, name, kind, interval, amount_cents").then(({ data }) => {
      if (alive && data?.length) {
        setRows(data.map(r => ({ slug: r.slug, name: r.name, kind: r.kind, interval: r.interval, amountCents: r.amount_cents })));
      }
    });
    return () => { alive = false; };
  }, []);
  return Object.fromEntries(rows.map(r => [r.slug, r]));
}
