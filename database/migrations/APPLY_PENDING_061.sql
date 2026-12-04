-- Paste into Supabase SQL Editor (or: supabase db query --linked -f this file). Applies 20261204120001 (Starter = $1.99 once for 14 days), then checks it.
-- Order: apply this FIRST, then deploy the server function, then the frontend.
BEGIN;
-- Starter is $1.99 for 14 days, paid once (owner, 2026-12-04).
--
-- Before: Starter was a $1.99/month (or $19.10/year) subscription that
-- renewed with no end date (060).
-- After:  Starter is a one-time $1.99 card payment for 14 days of Starter
--         (1 GB, 1 Legacy + 1 Guardian contact). It never renews and nothing
--         else is charged. On day 15 the vault locks behind "Your 14-day
--         Starter has ended, choose a plan" until a paid plan (Foundation and
--         up) is bought. Each account can buy Starter once. Stored files are
--         kept.
--
-- How:
--   * subscription_plans.pass_days: NULL for a normal monthly/yearly plan,
--     14 for Starter. Checkout sells a plan with pass_days as a one-time
--     payment (routes/billing.ts) instead of a subscription.
--   * starter_passes: one row per account that bought Starter, written only
--     by the Stripe webhook. ends_at is when it stops.
--   * apply_user_entitlements: with no live subscription, an unexpired pass
--     puts the account on 'starter'; an ended pass puts it back on 'none'.
--   * expire_starter_passes(), run every 15 minutes by pg_cron, applies the
--     end without waiting for anyone to sign in. The app also checks ends_at
--     itself, so the wall shows on time even between runs.
--   * No overage on Starter: there is no subscription to bill it to, so
--     uploads stop at 1 GB (overage_rate 0). The annual price is unused.
--
-- Every statement is idempotent.

ALTER TABLE public.subscription_plans
  ADD COLUMN IF NOT EXISTS pass_days INTEGER CHECK (pass_days IS NULL OR pass_days BETWEEN 1 AND 365);

UPDATE public.subscription_plans SET
  pass_days     = 14,
  price_monthly = 1.99,
  price_annual  = 1.99,
  overage_rate  = 0,
  updated_at    = NOW()
WHERE id = 'starter';

-- ── The pass itself ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.starter_passes (
  user_id                    UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  plan_id                    TEXT NOT NULL DEFAULT 'starter' REFERENCES public.subscription_plans(id),
  days                       INTEGER NOT NULL,
  amount_cents               INTEGER NOT NULL,
  started_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at                    TIMESTAMPTZ NOT NULL,
  stripe_checkout_session_id TEXT UNIQUE,
  stripe_payment_intent_id   TEXT UNIQUE,
  refunded_at                TIMESTAMPTZ,
  livemode                   BOOLEAN,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_starter_passes_ends ON public.starter_passes(ends_at);

ALTER TABLE public.starter_passes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS starter_passes_own_read ON public.starter_passes;
CREATE POLICY starter_passes_own_read ON public.starter_passes
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
REVOKE ALL ON public.starter_passes FROM anon, authenticated;
GRANT SELECT ON public.starter_passes TO authenticated;

-- ── Entitlements (059's body plus the pass) ─────────────────────────────
CREATE OR REPLACE FUNCTION public.apply_user_entitlements(p_user UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_plan  public.subscriptions%ROWTYPE;
  v_dr    public.subscriptions%ROWTYPE;
  v_user  public.users%ROWTYPE;
  v_pass  public.starter_passes%ROWTYPE;
  v_ever  BOOLEAN;
BEGIN
  SELECT * INTO v_user FROM public.users WHERE id = p_user FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT * INTO v_plan FROM public.subscriptions
   WHERE user_id = p_user AND product_line = 'plan' AND status IN ('active','trialing','past_due')
   ORDER BY (id LIKE 'comp\_%') DESC, updated_at DESC
   LIMIT 1;

  IF FOUND THEN
    UPDATE public.users SET
      plan                   = v_plan.plan_id,
      plan_status            = CASE WHEN v_user.plan_status = 'paused' THEN 'paused'
                                    WHEN v_plan.status = 'past_due' THEN 'past_due'
                                    ELSE 'active' END,
      stripe_subscription_id = CASE WHEN v_plan.id LIKE 'comp\_%' THEN NULL ELSE v_plan.id END,
      subscription_waived    = (v_plan.id LIKE 'comp\_%'),
      waive_reason           = CASE WHEN v_plan.id LIKE 'comp\_%' THEN v_plan.comp_reason ELSE NULL END
    WHERE id = p_user;
  ELSE
    SELECT * INTO v_pass FROM public.starter_passes WHERE user_id = p_user;
    IF FOUND AND v_pass.refunded_at IS NULL AND v_pass.ends_at > NOW() THEN
      -- Inside the 14 days.
      UPDATE public.users SET
        plan                   = v_pass.plan_id,
        plan_status            = CASE WHEN v_user.plan_status = 'paused' THEN 'paused' ELSE 'active' END,
        stripe_subscription_id = NULL,
        subscription_waived    = FALSE,
        waive_reason           = NULL
      WHERE id = p_user;
    ELSIF FOUND AND v_user.plan = v_pass.plan_id THEN
      -- The 14 days are over (or refunded): back to "choose a plan".
      UPDATE public.users SET
        plan                   = 'none',
        plan_status            = CASE WHEN v_user.plan_status = 'paused' THEN 'paused' ELSE 'active' END,
        stripe_subscription_id = NULL,
        subscription_waived    = FALSE,
        waive_reason           = NULL
      WHERE id = p_user;
    ELSE
      SELECT EXISTS (SELECT 1 FROM public.subscriptions WHERE user_id = p_user AND product_line = 'plan') INTO v_ever;
      IF v_ever OR v_user.plan <> 'none' THEN
        UPDATE public.users SET
          plan_status            = CASE WHEN v_user.plan_status = 'paused' THEN 'paused' ELSE 'cancelled' END,
          stripe_subscription_id = NULL,
          subscription_waived    = FALSE
        WHERE id = p_user;
      END IF;
    END IF;
  END IF;

  SELECT * INTO v_dr FROM public.subscriptions
   WHERE user_id = p_user AND product_line = 'dr_addon' AND status IN ('active','trialing','past_due')
   ORDER BY updated_at DESC LIMIT 1;
  IF FOUND THEN
    INSERT INTO public.disaster_recovery_state (user_id, addon_active, addon_source, addon_subscription_id, addon_current_period_end, updated_at)
    VALUES (p_user, TRUE, 'stripe', v_dr.id, v_dr.current_period_end, NOW())
    ON CONFLICT (user_id) DO UPDATE SET
      addon_active = TRUE, addon_source = 'stripe', addon_subscription_id = v_dr.id,
      addon_current_period_end = v_dr.current_period_end, updated_at = NOW();
  ELSE
    UPDATE public.disaster_recovery_state
       SET addon_active = FALSE, addon_subscription_id = NULL, addon_current_period_end = NULL, updated_at = NOW()
     WHERE user_id = p_user AND addon_source = 'stripe';
  END IF;

  PERFORM public.ensure_open_usage_period(p_user);
END; $$;
REVOKE EXECUTE ON FUNCTION public.apply_user_entitlements(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_user_entitlements(UUID) TO service_role;

-- ── Ending passes on time ───────────────────────────────────────────────
-- Accounts still on Starter whose pass has ended and who have no live plan
-- subscription. Returns how many were moved back to 'none'.
CREATE OR REPLACE FUNCTION public.expire_starter_passes()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r RECORD;
  n INTEGER := 0;
BEGIN
  FOR r IN
    SELECT p.user_id FROM public.starter_passes p
      JOIN public.users u ON u.id = p.user_id
     WHERE u.plan = p.plan_id
       AND (p.ends_at <= NOW() OR p.refunded_at IS NOT NULL)
       AND NOT EXISTS (
         SELECT 1 FROM public.subscriptions s
          WHERE s.user_id = p.user_id AND s.product_line = 'plan' AND s.status IN ('active','trialing','past_due'))
  LOOP
    PERFORM public.apply_user_entitlements(r.user_id);
    n := n + 1;
  END LOOP;
  RETURN n;
END; $$;
REVOKE EXECUTE ON FUNCTION public.expire_starter_passes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_starter_passes() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('starter-pass-expiry', '*/15 * * * *', 'SELECT public.expire_starter_passes()');
  ELSE
    RAISE NOTICE 'pg_cron is missing: schedule SELECT public.expire_starter_passes() every 15 minutes by hand.';
  END IF;
END $$;
COMMIT;

-- ── Checks ──────────────────────────────────────────────────────────────
-- Expect: starter | 1.99 | 1.99 | 0.0000 | 14
SELECT id, price_monthly, price_annual, overage_rate, pass_days FROM public.subscription_plans WHERE id = 'starter';
-- Expect: one row, schedule */15 * * * *
SELECT jobname, schedule, command FROM cron.job WHERE jobname = 'starter-pass-expiry';
-- Anyone still on the OLD $1.99/month Starter subscription keeps renewing until cancelled in Stripe.
-- Expect: no rows. If there are rows, tell the owner before doing anything.
SELECT s.id, s.status, s.livemode, s.interval, u.email
  FROM public.subscriptions s JOIN public.users u ON u.id = s.user_id
 WHERE s.plan_id = 'starter' AND s.status IN ('active','trialing','past_due') AND s.id NOT LIKE 'comp\_%';
