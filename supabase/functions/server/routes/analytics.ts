// Backs the Command Center overview/analytics tabs in MasterAdmin.tsx.
// Only computes metrics the schema actually supports (users, plans, payments,
// storage_usage; gender/birthdate/country/device_type/referral_source on
// public.users since migration 020; state/city/relationship_status since
// 20261203140001; DAU/MAU/session-length/feature-adoption from
// public.app_events since migration 021). Every list is read to the end
// (lib/fetchAll.ts): PostgREST stops at 1,000 rows, which used to cap totals.
// Satisfaction (NPS) and support tickets have no table, so those panels stay
// "NotCollected" in MasterAdmin.tsx.
import { Hono } from "npm:hono";
import { fetchAll } from "../lib/fetchAll.ts";
import { adminClient } from "../lib/supabaseAdmin.ts";
import { isLivemode } from "../lib/stripe.ts";

const analytics = new Hono();

// GET /admin/analytics/overview
analytics.get("/overview", async (c) => {
  const db = adminClient();

  const [
    { count: totalUsers, error: usersErr },
    { data: planRows, error: planErr },
    { data: plans, error: plansDefErr },
    { data: payments, error: paymentsErr },
    { data: paidSubs, error: subsErr },
    { data: products, error: productsErr },
  ] = await Promise.all([
    db.from("users").select("id", { count: "exact", head: true }),
    fetchAll<{ plan: string; plan_status: string }>((from, to) =>
      db.from("users").select("id, plan, plan_status").order("id").range(from, to))
      .then((data) => ({ data, error: null }), (e: Error) => ({ data: null, error: { message: e.message } })),
    db.from("subscription_plans").select("id, price_monthly, price_annual"),
    // Every succeeded payment in the current Stripe mode (test payments made
    // while setting up must not show as revenue), read in pages.
    fetchAll<{ amount_usd: number; status: string; type: string; created_at: string }>((from, to) =>
      db.from("payments").select("amount_usd, status, type, created_at").eq("livemode", isLivemode()).eq("status", "succeeded")
        .order("created_at", { ascending: false }).order("id").range(from, to))
      .then((data) => ({ data, error: null }), (e: Error) => ({ data: null, error: { message: e.message } })),
    // MRR counts paying Stripe subscriptions in the current mode only: not
    // users.plan (unpaid accounts keep a plan id), not comps, not test data.
    db.from("subscriptions").select("product_line, plan_id, product_slug, interval")
      .in("status", ["active", "past_due"]).eq("livemode", isLivemode()).not("id", "like", "comp_%"),
    db.from("billing_products").select("slug, amount_cents"),
  ]);

  if (usersErr) return c.json({ error: usersErr.message }, 500);
  if (planErr) return c.json({ error: planErr.message }, 500);
  if (plansDefErr) return c.json({ error: plansDefErr.message }, 500);
  if (paymentsErr) return c.json({ error: paymentsErr.message }, 500);
  if (subsErr) return c.json({ error: subsErr.message }, 500);
  if (productsErr) return c.json({ error: productsErr.message }, 500);

  const planById = new Map((plans ?? []).map((p) => [p.id, p]));
  const productCents = new Map((products ?? []).map((p) => [p.slug, Number(p.amount_cents)]));

  const usersByPlan: Record<string, number> = {};
  for (const row of planRows ?? []) usersByPlan[row.plan] = (usersByPlan[row.plan] ?? 0) + 1;

  // Yearly subscriptions count as a twelfth of the yearly price.
  let mrr = 0;
  for (const s of paidSubs ?? []) {
    const yearly = s.interval === "year";
    if (s.product_line === "plan") {
      const p = planById.get(s.plan_id);
      if (p) mrr += yearly ? Number(p.price_annual) / 12 : Number(p.price_monthly);
    } else {
      const dollars = (productCents.get(s.product_slug) ?? 0) / 100;
      mrr += yearly ? dollars / 12 : dollars;
    }
  }

  const revenueByType: Record<string, number> = {};
  let totalRevenue = 0;
  for (const p of payments ?? []) {
    if (p.status !== "succeeded") continue;
    revenueByType[p.type] = (revenueByType[p.type] ?? 0) + Number(p.amount_usd);
    totalRevenue += Number(p.amount_usd);
  }

  // Month-over-month growth: accounts now vs accounts that existed when this
  // month began.
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const { count: atMonthStart } = await db.from("users").select("id", { count: "exact", head: true }).lt("created_at", monthStart.toISOString());
  const userGrowthPct = atMonthStart ? Math.round((((totalUsers ?? 0) - atMonthStart) / atMonthStart) * 1000) / 10 : null;

  return c.json({
    totalUsers,
    userGrowthPct,
    usersByPlan,
    mrr: Math.round(mrr * 100) / 100,
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    revenueByType,
  });
});

// GET /admin/analytics/payments — every payment record (test and live, with
// livemode shown), for the Transaction History export in System → Settings.
analytics.get("/payments", async (c) => {
  let data;
  try {
    data = await fetchAll<Record<string, unknown> & { users: unknown }>((from, to) => adminClient()
      .from("payments")
      .select("id, user_id, type, amount_usd, status, livemode, description, stripe_payment_intent, stripe_invoice_id, paid_at, created_at, users:user_id(email, full_name)")
      .order("created_at", { ascending: false }).order("id")
      .range(from, to));
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
  return c.json({
    payments: data.map(({ users, ...p }) => {
      const u = users as { email?: string; full_name?: string } | null;
      return { ...p, user_email: u?.email ?? null, user_name: u?.full_name ?? null };
    }),
  });
});

function monthKey(iso: string): string {
  return iso.slice(0, 7); // "YYYY-MM"
}

// GET /admin/analytics/revenue-trend — last 6 months of subscription / overage
// / affiliate-commission dollars, for the Revenue tab's bar chart.
analytics.get("/revenue-trend", async (c) => {
  const db = adminClient();
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
  sixMonthsAgo.setDate(1);
  const since = sixMonthsAgo.toISOString();

  const [{ data: payments, error: paymentsErr }, { data: payouts, error: payoutsErr }] = await Promise.all([
    fetchAll<{ amount_usd: number; type: string; status: string; created_at: string }>((from, to) =>
      db.from("payments").select("amount_usd, type, status, created_at").eq("status", "succeeded").eq("livemode", isLivemode())
        .gte("created_at", since).order("created_at").order("id").range(from, to))
      .then((data) => ({ data, error: null }), (e: Error) => ({ data: null, error: { message: e.message } })),
    fetchAll<{ amount: number; payout_type: string; status: string; processed_at: string | null }>((from, to) =>
      db.from("payouts").select("id, amount, payout_type, status, processed_at").eq("status", "paid").gte("processed_at", since)
        .order("processed_at").order("id").range(from, to))
      .then((data) => ({ data, error: null }), (e: Error) => ({ data: null, error: { message: e.message } })),
  ]);

  if (paymentsErr) return c.json({ error: paymentsErr.message }, 500);
  if (payoutsErr) return c.json({ error: payoutsErr.message }, 500);

  const months: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    months.push(monthKey(d.toISOString()));
  }

  const byMonth: Record<string, { month: string; mrr: number; overage: number; affiliates: number }> = {};
  for (const m of months) byMonth[m] = { month: m, mrr: 0, overage: 0, affiliates: 0 };

  for (const p of payments ?? []) {
    const m = monthKey(p.created_at);
    if (!byMonth[m]) continue;
    if (p.type === "subscription" || p.type === "upgrade") byMonth[m].mrr += Number(p.amount_usd);
    else if (p.type === "overage") byMonth[m].overage += Number(p.amount_usd);
  }
  for (const p of payouts ?? []) {
    if (p.payout_type !== "affiliate" || !p.processed_at) continue;
    const m = monthKey(p.processed_at);
    if (!byMonth[m]) continue;
    byMonth[m].affiliates += Number(p.amount);
  }

  return c.json({ trend: months.map((m) => byMonth[m]) });
});

// GET /admin/analytics/storage — per-plan average utilization + platform totals.
analytics.get("/storage", async (c) => {
  const db = adminClient();
  const period = new Date().toISOString().slice(0, 7);

  const [{ data: plans, error: plansErr }, { data: usage, error: usageErr }, { data: setting }] = await Promise.all([
    db.from("subscription_plans").select("id, name, storage_gb"),
    fetchAll<Record<string, unknown>>((from, to) =>
      db.from("storage_usage").select("user_id, used_bytes, overage_bytes, plan_limit_gb, billing_period, users(plan)").eq("billing_period", period)
        .order("user_id").range(from, to))
      .then((data) => ({ data, error: null }), (e: Error) => ({ data: null, error: { message: e.message } })),
    db.from("admin_settings").select("value").eq("key", "overage_rate_per_gb").maybeSingle(),
  ]);

  if (plansErr) return c.json({ error: plansErr.message }, 500);
  if (usageErr) return c.json({ error: usageErr.message }, 500);

  type UsageRow = { used_bytes: number; overage_bytes: number; users: { plan: string } | null };
  const rows = (usage ?? []) as unknown as UsageRow[];

  const byPlan: Record<string, { totalBytes: number; count: number }> = {};
  let totalBytes = 0;
  let totalOverageBytes = 0;
  for (const row of rows) {
    const planId = row.users?.plan;
    if (planId) {
      byPlan[planId] ??= { totalBytes: 0, count: 0 };
      byPlan[planId].totalBytes += Number(row.used_bytes);
      byPlan[planId].count += 1;
    }
    totalBytes += Number(row.used_bytes);
    totalOverageBytes += Number(row.overage_bytes);
  }

  const GB = 1024 ** 3;
  const perPlan = (plans ?? []).map((p) => {
    const agg = byPlan[p.id];
    const avgUsedGb = agg && agg.count ? agg.totalBytes / agg.count / GB : 0;
    return { plan: p.id, planName: p.name, avgUsedGb: Math.round(avgUsedGb * 10) / 10, limitGb: p.storage_gb };
  });

  const userCount = rows.length;

  return c.json({
    perPlan,
    totals: {
      // Bytes too: whole GB showed "0 GB" while the platform is small.
      totalStorageBytes: totalBytes,
      totalOverageBytes,
      usersWithOverage: rows.filter((r) => Number(r.overage_bytes) > 0).length,
      usersMeasured: userCount,
      totalStorageGb: Math.round(totalBytes / GB),
      totalOverageGb: Math.round(totalOverageBytes / GB),
      avgPerUserGb: userCount ? Math.round((totalBytes / userCount / GB) * 10) / 10 : 0,
      overageRatePerGb: setting?.value ? Number(setting.value) : null,
    },
  });
});

// GET /admin/analytics/demographics — gender / age / country / device /
// referral-source breakdowns from public.users (migration 020). Counts only
// non-null values per field so an account that skipped one question doesn't
// skew another field's distribution; each panel's own total is returned
// alongside so the frontend can show "N of totalUsers reported".
analytics.get("/demographics", async (c) => {
  const db = adminClient();

  type DemoRow = { gender: string | null; birthdate: string | null; country: string | null; device_type: string | null;
    referral_source: string | null; state: string | null; city: string | null; relationship_status: string | null; plan: string | null };
  let rows: DemoRow[];
  try {
    rows = await fetchAll<DemoRow>((from, to) => db.from("users")
      .select("id, gender, birthdate, country, device_type, referral_source, state, city, relationship_status, plan")
      .eq("is_admin", false).order("id").range(from, to));
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }

  type Field = "gender" | "country" | "device_type" | "referral_source" | "relationship_status";
  const count = (field: Field) => {
    const out: Record<string, number> = {};
    for (const r of rows) {
      const v = r[field];
      if (!v) continue;
      out[v] = (out[v] ?? 0) + 1;
    }
    return out;
  };
  // Free text: grouped case- and space-insensitively, shown with the most
  // common spelling. Top 10.
  const top = (pick: (r: DemoRow) => string | null, limit = 10) => {
    const groups = new Map<string, { label: string; n: number; spellings: Map<string, number> }>();
    let reported = 0;
    for (const r of rows) {
      const raw = pick(r)?.trim().replace(/\s+/g, " ");
      if (!raw) continue;
      reported++;
      const key = raw.toLowerCase();
      const g = groups.get(key) ?? { label: raw, n: 0, spellings: new Map() };
      g.n++; g.spellings.set(raw, (g.spellings.get(raw) ?? 0) + 1);
      groups.set(key, g);
    }
    const list = [...groups.values()].map((g) => ({
      label: [...g.spellings.entries()].sort((x, y) => y[1] - x[1])[0][0], count: g.n,
    })).sort((x, y) => y.count - x.count).slice(0, limit);
    return { top: list, reported };
  };

  const AGE_BUCKETS = ["18-24", "25-34", "35-44", "45-54", "55-64", "65-74", "75+"] as const;
  function ageBucket(birthdate: string): typeof AGE_BUCKETS[number] | null {
    const dob = new Date(birthdate);
    if (Number.isNaN(dob.getTime())) return null;
    const now = new Date();
    let age = now.getFullYear() - dob.getFullYear();
    const monthDiff = now.getMonth() - dob.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < dob.getDate())) age--;
    if (age < 18) return null;
    if (age <= 24) return "18-24";
    if (age <= 34) return "25-34";
    if (age <= 44) return "35-44";
    if (age <= 54) return "45-54";
    if (age <= 64) return "55-64";
    if (age <= 74) return "65-74";
    return "75+";
  }
  function ageOf(birthdate: string): number | null {
    const dob = new Date(birthdate);
    if (Number.isNaN(dob.getTime())) return null;
    const now = new Date();
    let age = now.getFullYear() - dob.getFullYear();
    if (now.getMonth() < dob.getMonth() || (now.getMonth() === dob.getMonth() && now.getDate() < dob.getDate())) age--;
    return age >= 18 && age < 120 ? age : null;
  }

  const ageDistribution: Record<string, number> = {};
  // Most common plan in each age group (the Figma age table's "Avg Plan").
  const planByAge: Record<string, Record<string, number>> = {};
  const ages: number[] = [];
  for (const r of rows) {
    if (!r.birthdate) continue;
    const bucket = ageBucket(r.birthdate);
    const age = ageOf(r.birthdate);
    if (!bucket || age === null) continue;
    ageDistribution[bucket] = (ageDistribution[bucket] ?? 0) + 1;
    ages.push(age);
    if (r.plan) { planByAge[bucket] ??= {}; planByAge[bucket][r.plan] = (planByAge[bucket][r.plan] ?? 0) + 1; }
  }
  ages.sort((x, y) => x - y);
  const medianAge = ages.length
    ? (ages.length % 2 ? ages[(ages.length - 1) / 2] : Math.round(((ages[ages.length / 2 - 1] + ages[ages.length / 2]) / 2) * 10) / 10)
    : null;
  const topPlanByAge = Object.fromEntries(Object.entries(planByAge).map(([b, plans]) =>
    [b, Object.entries(plans).sort((x, y) => y[1] - x[1])[0][0]]));

  const totalUsers = rows.length;
  // US accounts: the country field stores "United States" (Account Settings),
  // older rows may hold a code.
  const isUS = (country: string | null) => !!country && /^(united states|us|usa|u\.s\.a?\.?)$/i.test(country.trim());

  return c.json({
    totalUsers,
    gender: { counts: count("gender"), reported: rows.filter((r) => r.gender).length },
    age: { counts: ageDistribution, reported: ages.length, median: medianAge, topPlan: topPlanByAge },
    country: { counts: count("country"), reported: rows.filter((r) => r.country).length },
    usShare: { us: rows.filter((r) => isUS(r.country)).length, reported: rows.filter((r) => r.country).length },
    device: { counts: count("device_type"), reported: rows.filter((r) => r.device_type).length },
    referralSource: { counts: count("referral_source"), reported: rows.filter((r) => r.referral_source).length },
    relationship: { counts: count("relationship_status"), reported: rows.filter((r) => r.relationship_status).length },
    states: top((r) => r.state),
    cities: top((r) => r.city ? (r.state ? `${r.city.trim()}, ${r.state.trim()}` : r.city) : null),
  });
});

// GET /admin/analytics/engagement — DAU/MAU, average session length, and
// per-screen feature-adoption percentages from public.app_events (migration
// 021). Windowed to the last 30 days rather than all-time so the numbers
// track current usage, not a shrinking historical average as the table grows.
analytics.get("/engagement", async (c) => {
  const db = adminClient();

  const since30 = new Date();
  since30.setDate(since30.getDate() - 30);
  const since1 = new Date();
  since1.setDate(since1.getDate() - 1);

  const [{ count: totalUsers, error: usersErr }, { data: events, error: eventsErr }] = await Promise.all([
    db.from("users").select("id", { count: "exact", head: true }),
    fetchAll<{ user_id: string; session_id: string; path: string | null; created_at: string }>((from, to) =>
      db.from("app_events").select("user_id, session_id, path, created_at").gte("created_at", since30.toISOString())
        .order("created_at").order("id").range(from, to))
      .then((data) => ({ data, error: null }), (e: Error) => ({ data: null, error: { message: e.message } })),
  ]);

  if (usersErr) return c.json({ error: usersErr.message }, 500);
  if (eventsErr) return c.json({ error: eventsErr.message }, 500);

  const rows = events ?? [];
  const dau = new Set<string>();
  const mau = new Set<string>();
  const featureUsers = new Map<string, Set<string>>();
  const sessions = new Map<string, { min: number; max: number }>();

  for (const r of rows) {
    const t = new Date(r.created_at).getTime();
    mau.add(r.user_id);
    if (t >= since1.getTime()) dau.add(r.user_id);
    if (r.path) {
      if (!featureUsers.has(r.path)) featureUsers.set(r.path, new Set());
      featureUsers.get(r.path)!.add(r.user_id);
    }
    const s = sessions.get(r.session_id);
    if (!s) sessions.set(r.session_id, { min: t, max: t });
    else { s.min = Math.min(s.min, t); s.max = Math.max(s.max, t); }
  }

  const sessionSecondsList = [...sessions.values()].map((s) => (s.max - s.min) / 1000);
  const avgSessionSeconds = sessionSecondsList.length
    ? Math.round(sessionSecondsList.reduce((a, b) => a + b, 0) / sessionSecondsList.length)
    : 0;

  const featureAdoption: Record<string, number> = {};
  for (const [path, users] of featureUsers) {
    featureAdoption[path] = totalUsers ? Math.round((users.size / totalUsers) * 1000) / 10 : 0;
  }

  // Average daily / monthly active members for the last six months (SQL,
  // migration 20261203140001), for the Monthly Engagement bars.
  const { data: monthly, error: monthlyErr } = await db.rpc("admin_engagement_monthly", { p_months: 6 });
  if (monthlyErr) return c.json({ error: monthlyErr.message }, 500);

  return c.json({
    totalUsers,
    monthly: ((monthly ?? []) as { month: string; avg_dau: number | string; mau: number | string }[])
      .map((m) => ({ month: m.month, avgDau: Number(m.avg_dau), mau: Number(m.mau) })),
    dau: dau.size,
    mau: mau.size,
    avgSessionSeconds,
    sessionCount: sessions.size,
    featureAdoption,
  });
});

// GET /admin/analytics/health — the Figma panels that need subscription
// history and per-member counts: churn, growth vs churn, retention, vault
// completion and the Platform Health tiles. Paid plan subscriptions only
// (no comps, no test-mode rows) for churn, retention, ARPU and LTV. Every
// per-member tile leaves admins out of both sides of the division.
analytics.get("/health", async (c) => {
  const db = adminClient();
  type Sub = { id: string; plan_id: string | null; interval: string | null; status: string; created_at: string; canceled_at: string | null; ended_at: string | null };
  const count = async (q: PromiseLike<{ count: number | null; error: { message: string } | null }>) => {
    const { count: n, error } = await q;
    if (error) throw new Error(error.message);
    return n ?? 0;
  };
  try {
    const now = new Date();
    const monthStarts: Date[] = [];
    for (let i = 5; i >= 0; i--) monthStarts.push(new Date(now.getFullYear(), now.getMonth() - i, 1));

    const [subs, plans, completion, members, feesPaid, wgClients, verifiedContacts, vaultDocs, twoFactor, signupsByMonth, usage] = await Promise.all([
      fetchAll<Sub>((from, to) => db.from("subscriptions")
        .select("id, plan_id, interval, status, created_at, canceled_at, ended_at")
        .eq("product_line", "plan").eq("livemode", isLivemode()).not("id", "like", "comp_%")
        .order("created_at").order("id").range(from, to)),
      db.from("subscription_plans").select("id, price_monthly, price_annual").then(({ data, error }) => { if (error) throw new Error(error.message); return data ?? []; }),
      db.rpc("admin_vault_completion").then(({ data, error }) => { if (error) throw new Error(error.message); return (data ?? []) as { filled: number; members: number | string }[]; }),
      count(db.from("users").select("id", { count: "exact", head: true }).eq("is_admin", false)),
      count(db.from("legacy_continuation_fees").select("id, users!legacy_continuation_fees_user_id_fkey!inner(is_admin)", { count: "exact", head: true })
        .eq("status", "paid").eq("users.is_admin", false)),
      count(db.from("wg_clients").select("id", { count: "exact", head: true }).in("status", ["intake", "active"])),
      count(db.from("contacts").select("id", { count: "exact", head: true }).not("id_verified_at", "is", null)),
      count(db.from("vault_documents").select("id, users!inner(is_admin)", { count: "exact", head: true }).eq("users.is_admin", false)),
      // account_2fa_settings points at auth.users, so it can't be joined to
      // users: admins are taken out by id.
      Promise.all([
        fetchAll<{ user_id: string }>((from, to) => db.from("account_2fa_settings").select("user_id").eq("enabled", true).order("user_id").range(from, to)),
        fetchAll<{ id: string }>((from, to) => db.from("users").select("id").eq("is_admin", true).order("id").range(from, to)),
      ]).then(([on, admins]) => {
        const adminIds = new Set(admins.map((a) => a.id));
        return on.filter((r) => !adminIds.has(r.user_id)).length;
      }),
      Promise.all(monthStarts.map((start, i) => {
        const end = i < monthStarts.length - 1 ? monthStarts[i + 1] : new Date(now.getFullYear(), now.getMonth() + 1, 1);
        return count(db.from("users").select("id", { count: "exact", head: true })
          .gte("created_at", start.toISOString()).lt("created_at", end.toISOString()));
      })),
      fetchAll<{ overage_bytes: number }>((from, to) => db.from("storage_usage").select("user_id, overage_bytes, users!inner(is_admin)")
        .eq("users.is_admin", false).eq("billing_period", now.toISOString().slice(0, 7)).order("user_id").range(from, to)),
    ]);

    const t = (iso: string | null) => (iso ? Date.parse(iso) : NaN);
    // When a subscription stopped: ended_at, or canceled_at once it is canceled.
    const endOf = (s: Sub) => (s.ended_at ? t(s.ended_at) : s.status === "canceled" && s.canceled_at ? t(s.canceled_at) : NaN);
    const live = (s: Sub, at: number) => t(s.created_at) <= at && !(endOf(s) <= at);

    // Monthly churn: of the paid plans live 30 days ago, the share that ended since.
    const windowStart = now.getTime() - 30 * 86_400_000;
    const atStart = subs.filter((s) => live(s, windowStart));
    const churned = atStart.filter((s) => endOf(s) > windowStart && endOf(s) <= now.getTime()).length;
    const monthlyChurn = atStart.length ? churned / atStart.length : null;
    const annualChurn = monthlyChurn === null ? null : 1 - Math.pow(1 - monthlyChurn, 12);

    // Growth vs churn, by calendar month.
    const months = monthStarts.map((start, i) => {
      const end = i < monthStarts.length - 1 ? monthStarts[i + 1].getTime() : now.getTime() + 1;
      return {
        month: start.toISOString().slice(0, 7),
        signups: signupsByMonth[i],
        cancellations: subs.filter((s) => endOf(s) >= start.getTime() && endOf(s) < end).length,
      };
    });

    // Retention: of the paid plans started at least k months ago, the share still live k months in.
    const retention = [1, 2, 3, 6, 12].map((k) => {
      const eligible = subs.filter((s) => {
        const start = new Date(s.created_at); start.setMonth(start.getMonth() + k);
        return start.getTime() <= now.getTime();
      });
      const kept = eligible.filter((s) => {
        const mark = new Date(s.created_at); mark.setMonth(mark.getMonth() + k);
        return !(endOf(s) <= mark.getTime());
      }).length;
      return { months: k, eligible: eligible.length, retained: kept, rate: eligible.length ? kept / eligible.length : null };
    });

    // ARPU from what live paid plans are worth a month; LTV = ARPU ÷ monthly churn.
    const planById = new Map(plans.map((p) => [p.id, p]));
    const paying = subs.filter((s) => ["active", "past_due"].includes(s.status));
    const mrr = paying.reduce((sum, s) => {
      const p = s.plan_id ? planById.get(s.plan_id) : undefined;
      return sum + (p ? (s.interval === "year" ? Number(p.price_annual) / 12 : Number(p.price_monthly)) : 0);
    }, 0);
    const arpu = paying.length ? mrr / paying.length : null;
    const ltv = arpu !== null && monthlyChurn ? arpu / monthlyChurn : null;

    // Vault completion: ten core areas → score buckets.
    const DOMAINS = 10;
    const buckets = [
      { label: "0–20%", min: 0, max: 20 }, { label: "21–40%", min: 21, max: 40 }, { label: "41–60%", min: 41, max: 60 },
      { label: "61–80%", min: 61, max: 80 }, { label: "81–100%", min: 81, max: 100 },
    ].map((b) => ({ ...b, members: 0 }));
    let scored = 0; let complete = 0; let started = 0;
    for (const row of completion) {
      const n = Number(row.members);
      const pct = Math.round((row.filled / DOMAINS) * 100);
      scored += n;
      if (row.filled === DOMAINS) complete += n;
      if (row.filled >= 1 && pct <= 20) started += n;
      const b = buckets.find((x) => pct >= x.min && pct <= x.max);
      if (b) b.members += n;
    }

    const round = (x: number | null, d = 1) => (x === null ? null : Math.round(x * 10 ** d) / 10 ** d);
    return c.json({
      churn: { monthlyPct: round(monthlyChurn === null ? null : monthlyChurn * 100), annualPct: round(annualChurn === null ? null : annualChurn * 100), liveAtStart: atStart.length, churned },
      growth: months,
      retention: retention.map((r) => ({ ...r, ratePct: round(r.rate === null ? null : r.rate * 100) })),
      vaultCompletion: {
        domains: DOMAINS, members: scored,
        buckets: buckets.map(({ label, members: m }) => ({ label, members: m })),
        completePct: scored ? round((complete / scored) * 100) : null,
        justStartedPct: scored ? round((started / scored) * 100) : null,
      },
      tiles: {
        members,
        payingSubscribers: paying.length,
        arpu: round(arpu, 2),
        ltv: round(ltv, 2),
        continuationFeePct: members ? round((feesPaid / members) * 100) : null,
        whiteGloveClients: wgClients,
        verifiedIdContacts: verifiedContacts,
        avgVaultDocs: members ? round(vaultDocs / members) : null,
        storageOveragePct: usage.length ? round((usage.filter((u) => Number(u.overage_bytes) > 0).length / usage.length) * 100) : null,
        twoFactorPct: members ? round((twoFactor / members) * 100) : null,
      },
    });
  } catch (err) {
    return c.json({ error: (err as Error).message }, 500);
  }
});

export default analytics;
