-- 60-day cleanup of lapsed accounts (Privacy Policy §6, 2026-12-09).
--
-- The Privacy Policy says an account whose subscription isn't renewed gets a
-- 60-day grace period, after which its data is permanently deleted. Until
-- now nothing did that. This adds the bookkeeping; the work itself runs in
-- the edge function (lib/lapsedCleanup.ts, POST /internal/accounts/
-- lapsed-cleanup), once a day from pg_cron.
--
-- Who counts as lapsed ("paid, then stopped"):
--   * cancelled      a paid (or comped) plan ended: cancelled, or the card
--                    kept failing until Stripe gave up;
--   * starter_ended  the one-time 14-day Starter pass ended (or was
--                    refunded) and no plan was bought.
-- Never counted: accounts that never paid anything, deceased members, admins,
-- partners, White Glove clients, paused accounts, anyone with payout records,
-- anyone with a legacy claim on their vault, anyone who is the linked login
-- of another member's legacy/guardian contact, and anyone with any live
-- subscription (a Disaster Recovery add-on included).
--
-- How the clock works:
--   * account_lapses holds one row per lapsed account. sync_account_lapses()
--     adds a row (delete_after = first seen + 60 days) and removes it the
--     moment the account stops qualifying (it reactivates, dies, becomes
--     a partner, …). Reactivating and lapsing again starts a new 60 days.
--   * The edge function sends warnings 30, 7 and 1 day before delete_after,
--     and pushes delete_after out so each warning gives its full notice. An
--     account is deleted only after all three warnings went out. Nothing is
--     emailed or deleted while the switch (admin_settings
--     'platform.retention' → {"autoDelete": true}) is off; the clock still
--     runs so Master Admin can show who would be deleted and when.
--   * account_purges keeps a record of each deletion (no name or email).
--
-- Every statement is idempotent.

CREATE TABLE IF NOT EXISTS public.account_lapses (
  user_id      UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  reason       TEXT NOT NULL CHECK (reason IN ('cancelled', 'starter_ended')),
  lapsed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delete_after TIMESTAMPTZ NOT NULL,
  warned_30_at TIMESTAMPTZ,
  warned_7_at  TIMESTAMPTZ,
  warned_1_at  TIMESTAMPTZ,
  last_error   TEXT,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_account_lapses_delete_after ON public.account_lapses(delete_after);

CREATE TABLE IF NOT EXISTS public.account_purges (
  id           BIGSERIAL PRIMARY KEY,
  user_id      UUID NOT NULL,          -- the deleted account; no foreign key, the user is gone
  reason       TEXT NOT NULL,
  lapsed_at    TIMESTAMPTZ,
  delete_after TIMESTAMPTZ,
  warned_1_at  TIMESTAMPTZ,
  deleted_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_account_purges_deleted_at ON public.account_purges(deleted_at DESC);

-- Server only: no member or anonymous access at all.
ALTER TABLE public.account_lapses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_purges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_lapses FROM anon, authenticated;
REVOKE ALL ON public.account_purges FROM anon, authenticated;

-- Why `p_user` is lapsed ('cancelled' | 'starter_ended'), or NULL when the
-- account must not be cleaned up. Mirrors the plan wall in App.tsx
-- (walled = plan 'none', or plan_status 'cancelled', or an ended Starter),
-- minus never-paid accounts and the exclusions listed above.
CREATE OR REPLACE FUNCTION public.lapse_reason(p_user UUID)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  u      public.users%ROWTYPE;
  p      public.starter_passes%ROWTYPE;
  v_ever BOOLEAN;
  v_pass BOOLEAN;
BEGIN
  SELECT * INTO u FROM public.users WHERE id = p_user;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF u.deceased_at IS NOT NULL OR u.is_admin OR COALESCE(u.white_glove, FALSE)
     OR u.plan_status = 'paused' THEN
    RETURN NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM public.admin_accounts WHERE user_id = p_user)
     OR EXISTS (SELECT 1 FROM public.partners WHERE user_id = p_user)
     OR EXISTS (SELECT 1 FROM public.payouts WHERE recipient_user_id = p_user)
     OR EXISTS (SELECT 1 FROM public.legacy_claims WHERE owner_user_id = p_user)
     OR EXISTS (SELECT 1 FROM public.contacts WHERE contact_user_id = p_user AND owner_user_id <> p_user)
     OR EXISTS (SELECT 1 FROM public.subscriptions
                 WHERE user_id = p_user AND status IN ('active', 'trialing', 'past_due', 'incomplete', 'unpaid')) THEN
    RETURN NULL;
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.subscriptions WHERE user_id = p_user AND product_line = 'plan') INTO v_ever;
  SELECT * INTO p FROM public.starter_passes WHERE user_id = p_user;
  v_pass := FOUND;

  -- An unused or still-running Starter pass: not lapsed.
  IF v_pass AND p.refunded_at IS NULL AND p.ends_at > NOW() THEN RETURN NULL; END IF;

  IF u.plan_status = 'cancelled' AND (v_ever OR u.plan <> 'none') THEN RETURN 'cancelled'; END IF;
  IF u.plan IN ('none', 'starter') AND v_pass THEN
    RETURN CASE WHEN v_ever THEN 'cancelled' ELSE 'starter_ended' END;
  END IF;
  IF u.plan = 'none' AND v_ever THEN RETURN 'cancelled'; END IF;
  RETURN NULL;  -- active, or never paid
END; $$;
REVOKE EXECUTE ON FUNCTION public.lapse_reason(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lapse_reason(UUID) TO service_role;

-- Every account that is lapsed right now, with why.
CREATE OR REPLACE FUNCTION public.lapse_candidates()
RETURNS TABLE (user_id UUID, reason TEXT) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id, c.r FROM (
    SELECT u.id, public.lapse_reason(u.id) AS r
      FROM public.users u
     WHERE u.deceased_at IS NULL AND NOT u.is_admin
       AND (u.plan IN ('none', 'starter') OR u.plan_status = 'cancelled')
  ) c WHERE c.r IS NOT NULL;
$$;
REVOKE EXECUTE ON FUNCTION public.lapse_candidates() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lapse_candidates() TO service_role;

-- Brings account_lapses up to date. Returns {tracked, added, removed}.
CREATE OR REPLACE FUNCTION public.sync_account_lapses()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_added   INTEGER;
  v_removed INTEGER;
  v_tracked INTEGER;
BEGIN
  DELETE FROM public.account_lapses l
   WHERE NOT EXISTS (SELECT 1 FROM public.lapse_candidates() c WHERE c.user_id = l.user_id);
  GET DIAGNOSTICS v_removed = ROW_COUNT;

  UPDATE public.account_lapses l SET reason = c.reason, updated_at = NOW()
    FROM public.lapse_candidates() c
   WHERE c.user_id = l.user_id AND l.reason <> c.reason;

  INSERT INTO public.account_lapses (user_id, reason, lapsed_at, delete_after)
  SELECT c.user_id, c.reason, NOW(), NOW() + INTERVAL '60 days'
    FROM public.lapse_candidates() c
   WHERE NOT EXISTS (SELECT 1 FROM public.account_lapses l WHERE l.user_id = c.user_id);
  GET DIAGNOSTICS v_added = ROW_COUNT;

  SELECT COUNT(*) INTO v_tracked FROM public.account_lapses;
  RETURN jsonb_build_object('tracked', v_tracked, 'added', v_added, 'removed', v_removed);
END; $$;
REVOKE EXECUTE ON FUNCTION public.sync_account_lapses() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_account_lapses() TO service_role;

-- Daily at 15:23 UTC (morning in the US), same Vault secret as the other jobs.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'billing_cron_secret') THEN
    PERFORM cron.schedule(
      'lapsed-account-cleanup',
      '23 15 * * *',
      $job$
      SELECT net.http_post(
        url     := 'https://evedkmczpuficbzsvhts.supabase.co/functions/v1/server/make-server-b5ad85e0/internal/accounts/lapsed-cleanup',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'billing_cron_secret')
        ),
        body    := '{}'::jsonb,
        timeout_milliseconds := 120000
      );
      $job$
    );
  ELSE
    RAISE NOTICE 'pg_cron or the billing_cron_secret Vault secret is missing: schedule lapsed-account-cleanup by hand (see database/cron/billing_rollover.template.sql).';
  END IF;
END $$;
