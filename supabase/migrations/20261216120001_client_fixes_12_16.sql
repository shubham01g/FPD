-- 2026-12-16 client fixes ("Fixes on FPD Master Admin and Dashboard").
--
--   1. Legacy / Guardian invitations: the contact answers Yes or No from the
--      email, every answer is kept (contact_invite_events), the member is
--      told, and an accepted contact has 7 days to pass a Didit ID check or
--      the invitation is cancelled ('expired').
--   2. Didit for contacts ('contact_invite') and for new members after they
--      pay ('onboarding'), each behind a Master Admin switch (admin_settings).
--   3. Comped ("waived") plans can end on a date: subscriptions.current_period_end
--      on a comp_ row, ended by expire_comped_plans() every 15 minutes.
--   4. System Health: stored checks, incidents with an update timeline,
--      alert recipients, the maintenance team and monitored API endpoints.
--      Every table has RLS on and no policies: only the server reads them.
--   5. Stripe Connect payout accounts for affiliates and partners (ACH).
--   6. Email Templates: one row for every email the platform sends.
--
-- Idempotent. Deploy order: `server` function first, then this file, then
-- the frontend.

-- ── 1. Contact invitations ──────────────────────────────────────────────
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.contacts'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) ILIKE '%verification_status%'
  LOOP
    EXECUTE format('ALTER TABLE public.contacts DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE public.contacts ADD CONSTRAINT contacts_verification_status_check
  CHECK (verification_status IN ('not_sent','pending','verified','rejected','declined','expired'));

ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS declined_at      TIMESTAMPTZ;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS identity_due_at  TIMESTAMPTZ;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS expired_at       TIMESTAMPTZ;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS identity_reminded_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_contacts_identity_due ON public.contacts(identity_due_at)
  WHERE identity_due_at IS NOT NULL AND expired_at IS NULL;

-- The member can't set the invitation answer columns themselves (same guard
-- as migration 20261110120001, plus the new columns). Only the server does.
CREATE OR REPLACE FUNCTION public.guard_contact_link_columns()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      NEW.contact_user_id := NULL; NEW.accepted_at := NULL;
      NEW.invite_token_hash := NULL; NEW.invite_token_expires_at := NULL;
      NEW.verification_status := 'not_sent';
      NEW.id_verified_at := NULL; NEW.id_verified_by := NULL;
      NEW.declined_at := NULL; NEW.identity_due_at := NULL; NEW.expired_at := NULL; NEW.identity_reminded_at := NULL;
    ELSE
      NEW.contact_user_id         := OLD.contact_user_id;
      NEW.accepted_at             := OLD.accepted_at;
      NEW.invite_token_hash       := OLD.invite_token_hash;
      NEW.invite_token_expires_at := OLD.invite_token_expires_at;
      NEW.verification_status     := OLD.verification_status;
      NEW.id_verified_at          := OLD.id_verified_at;
      NEW.id_verified_by          := OLD.id_verified_by;
      NEW.declined_at             := OLD.declined_at;
      NEW.identity_due_at         := OLD.identity_due_at;
      NEW.expired_at              := OLD.expired_at;
      NEW.identity_reminded_at    := OLD.identity_reminded_at;
    END IF;
  END IF;
  RETURN NEW;
END; $$;
ALTER FUNCTION public.guard_contact_link_columns() SET search_path = public;

CREATE TABLE IF NOT EXISTS public.contact_invite_events (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id     UUID REFERENCES public.contacts(id) ON DELETE SET NULL,
  owner_user_id  UUID REFERENCES public.users(id) ON DELETE CASCADE,
  contact_name   TEXT,
  contact_email  TEXT,
  contact_type   TEXT,
  event          TEXT NOT NULL CHECK (event IN ('sent','accepted','declined','id_verified','expired')),
  actor_user_id  UUID,
  ip_address     TEXT,
  user_agent     TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_contact_invite_events_owner ON public.contact_invite_events(owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contact_invite_events_contact ON public.contact_invite_events(contact_id, created_at DESC);
ALTER TABLE public.contact_invite_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS contact_invite_events_owner_read ON public.contact_invite_events;
CREATE POLICY contact_invite_events_owner_read ON public.contact_invite_events
  FOR SELECT TO authenticated USING (owner_user_id = auth.uid());

-- ── 2. Didit purposes + switches ────────────────────────────────────────
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.identity_verifications'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) ILIKE '%purpose%'
  LOOP
    EXECUTE format('ALTER TABLE public.identity_verifications DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE public.identity_verifications ADD CONSTRAINT identity_verifications_purpose_check
  CHECK (purpose IN ('settings','emergency_recovery','contact_invite','onboarding'));

-- 'true' / 'false'. members_since: members created before it are not asked.
-- Both start OFF: Didit checks wait for the client's approval of the Privacy
-- Policy wording, then an admin turns them on in Identity Checks (Didit),
-- which also moves members_since to that moment.
INSERT INTO public.admin_settings (key, value, updated_at) VALUES
  ('didit_contacts_required', 'false', NOW()),
  ('didit_members_required',  'false', NOW()),
  ('didit_members_since',     to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), NOW())
ON CONFLICT (key) DO NOTHING;

-- ── 3. Comped plans that end on a date ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.expire_comped_plans()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; n integer := 0;
BEGIN
  FOR r IN SELECT id, user_id FROM public.subscriptions
            WHERE id LIKE 'comp\_%' AND status = 'active'
              AND current_period_end IS NOT NULL AND current_period_end <= NOW()
  LOOP
    UPDATE public.subscriptions SET status = 'canceled', canceled_at = NOW(), ended_at = NOW()
     WHERE id = r.id;
    UPDATE public.users SET subscription_waived = FALSE WHERE id = r.user_id;
    PERFORM public.apply_user_entitlements(r.user_id);
    n := n + 1;
  END LOOP;
  RETURN n;
END; $$;
REVOKE EXECUTE ON FUNCTION public.expire_comped_plans() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_comped_plans() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('comped-plan-expiry', '*/15 * * * *', 'SELECT public.expire_comped_plans()');
  ELSE
    RAISE NOTICE 'pg_cron is missing: schedule SELECT public.expire_comped_plans() every 15 minutes by hand.';
  END IF;
END $$;

-- ── 4. System Health ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.system_health_checks (
  id          BIGSERIAL PRIMARY KEY,
  service_id  TEXT        NOT NULL,          -- 'database', 'stripe', 'ep:<uuid>' …
  status      TEXT        NOT NULL CHECK (status IN ('operational','degraded','outage','unconfigured')),
  latency_ms  INTEGER,
  http_status INTEGER,
  detail      TEXT,
  source      TEXT        NOT NULL DEFAULT 'cron' CHECK (source IN ('cron','manual')),
  checked_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_shc_service_time ON public.system_health_checks(service_id, checked_at DESC);
CREATE INDEX IF NOT EXISTS idx_shc_time ON public.system_health_checks(checked_at DESC);

CREATE TABLE IF NOT EXISTS public.system_health_incidents (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title          TEXT        NOT NULL,
  description    TEXT        NOT NULL DEFAULT '',
  severity       TEXT        NOT NULL DEFAULT 'minor' CHECK (severity IN ('critical','major','minor')),
  status         TEXT        NOT NULL DEFAULT 'investigating'
                 CHECK (status IN ('investigating','identified','monitoring','resolved')),
  service_ids    TEXT[]      NOT NULL DEFAULT '{}',
  source         TEXT        NOT NULL DEFAULT 'manual' CHECK (source IN ('auto','manual')),
  -- [{ at, status, text, by }]
  updates        JSONB       NOT NULL DEFAULT '[]'::jsonb,
  started_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at    TIMESTAMPTZ,
  notified_at    TIMESTAMPTZ,
  notify_result  TEXT,
  created_by     TEXT
);
CREATE INDEX IF NOT EXISTS idx_shi_started ON public.system_health_incidents(started_at DESC);

CREATE TABLE IF NOT EXISTS public.system_health_alert_recipients (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT        NOT NULL,
  email       TEXT        NOT NULL,
  role        TEXT,
  notify_on   TEXT[]      NOT NULL DEFAULT '{critical,major}',
  active      BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.system_health_team (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT        NOT NULL,
  email       TEXT        NOT NULL,
  role        TEXT,
  phone       TEXT,
  on_call     BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.system_health_endpoints (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT        NOT NULL,
  url             TEXT        NOT NULL,
  method          TEXT        NOT NULL DEFAULT 'GET' CHECK (method IN ('GET','HEAD','POST')),
  expected_status INTEGER     NOT NULL DEFAULT 200,
  warn_ms         INTEGER     NOT NULL DEFAULT 1500,
  -- Slower than this counts as down (NULL: only a failed answer is down).
  down_ms         INTEGER,
  enabled         BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.system_health_endpoints ADD COLUMN IF NOT EXISTS down_ms INTEGER;

ALTER TABLE public.system_health_checks           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_health_incidents        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_health_alert_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_health_team             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_health_endpoints        ENABLE ROW LEVEL SECURITY;

-- Public pages the monitor checks from the start (admins add more).
INSERT INTO public.system_health_endpoints (name, url, method, expected_status, warn_ms)
SELECT * FROM (VALUES
  ('Website (finalpassdown.com)', 'https://finalpassdown.com/', 'GET', 200, 2500),
  ('Server health route', 'https://evedkmczpuficbzsvhts.supabase.co/functions/v1/server/make-server-b5ad85e0/health', 'GET', 200, 2000),
  ('Public pricing API', 'https://evedkmczpuficbzsvhts.supabase.co/functions/v1/server/make-server-b5ad85e0/public/platform', 'GET', 200, 2000)
) AS v(name, url, method, expected_status, warn_ms)
WHERE NOT EXISTS (SELECT 1 FROM public.system_health_endpoints);

CREATE OR REPLACE FUNCTION public.system_health_db_stats()
RETURNS JSONB LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
  SELECT jsonb_build_object(
    'connections',     (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()),
    'active_queries',  (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND state = 'active'),
    'max_connections', current_setting('max_connections')::int,
    'db_size_bytes',   pg_database_size(current_database())
  );
$$;
REVOKE ALL ON FUNCTION public.system_health_db_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.system_health_db_stats() TO service_role;

-- Keep 90 days of checks.
CREATE OR REPLACE FUNCTION public.system_health_prune()
RETURNS INTEGER LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH d AS (DELETE FROM public.system_health_checks WHERE checked_at < NOW() - INTERVAL '90 days' RETURNING 1)
  SELECT count(*)::int FROM d;
$$;
REVOKE ALL ON FUNCTION public.system_health_prune() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.system_health_prune() TO service_role;

-- Every 5 minutes, same Vault secret as the other jobs.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'billing_cron_secret') THEN
    PERFORM cron.schedule(
      'system-health-monitor',
      '*/5 * * * *',
      $job$
      SELECT net.http_post(
        url     := 'https://evedkmczpuficbzsvhts.supabase.co/functions/v1/server/make-server-b5ad85e0/internal/health/run',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'billing_cron_secret')
        ),
        body    := '{}'::jsonb,
        timeout_milliseconds := 60000
      );
      $job$
    );
  ELSE
    RAISE NOTICE 'pg_cron or the billing_cron_secret Vault secret is missing: schedule system-health-monitor by hand.';
  END IF;
END $$;

-- ── 5. Stripe Connect payout accounts ───────────────────────────────────
CREATE TABLE IF NOT EXISTS public.payout_accounts (
  user_id            UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  stripe_account_id  TEXT NOT NULL UNIQUE,
  kind               TEXT NOT NULL CHECK (kind IN ('affiliate','partner')),
  details_submitted  BOOLEAN NOT NULL DEFAULT FALSE,
  payouts_enabled    BOOLEAN NOT NULL DEFAULT FALSE,
  requirements_due   TEXT[]  NOT NULL DEFAULT '{}',
  bank_last4         TEXT,
  bank_name          TEXT,
  livemode           BOOLEAN NOT NULL DEFAULT FALSE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.payout_accounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payout_accounts_own_read ON public.payout_accounts;
CREATE POLICY payout_accounts_own_read ON public.payout_accounts
  FOR SELECT TO authenticated USING (user_id = auth.uid());

ALTER TABLE public.payouts ADD COLUMN IF NOT EXISTS stripe_transfer_id TEXT;

-- ── 6. Email Templates: every email the platform sends ──────────────────
INSERT INTO public.email_templates (id, category, name, subject, trigger_event, variables, html, is_active) VALUES
  ('contact_invite_response',   'Contacts',  'Contact accepted / declined (to the member)', '{{subject}}', 'contact_invite_response',   ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('contact_invite_verified',   'Contacts',  'Contact verified (to the member)', '{{subject}}', 'contact_invite_verified', ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('contact_invite_expired',    'Contacts',  'Contact invitation cancelled (7 days, no ID check)', '{{subject}}', 'contact_invite_expired', ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('contact_id_reminder',       'Contacts',  'Contact: finish your ID check (reminder)', '{{subject}}', 'contact_id_reminder',            ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('identity-verification',     'Security',  'Identity check decision',             '{{subject}}', 'identity-verification',     ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('partner_invite',            'Partners',  'Partner Program invitation',          '{{subject}}', 'partner_invite',            ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('partnership_welcome',       'Partners',  'Partner dashboard ready (login details)', '{{subject}}', 'partnership_welcome',   ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('wl_invite',                 'Partners',  'White Label setup invitation',        '{{subject}}', 'wl_invite',                 ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('retention_lapse_warning',   'Billing',   'Lapsed account deletion warning',     '{{subject}}', 'retention_lapse_warning',   ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('reminder_digest',           'Messages',  'Reminders digest',                    '{{subject}}', 'reminder_digest',           ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('storage_alert',             'Billing',   'Storage alert',                       '{{subject}}', 'storage_alert',             ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('disaster-recovery',         'Security',  'Disaster Recovery window',            '{{subject}}', 'disaster-recovery',         ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('concierge-staff',           'Concierge', 'White Glove staff invitation',        '{{subject}}', 'concierge-staff',           ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('announcement',              'Messages',  'Admin announcement',                  '{{subject}}', 'announcement',              ARRAY['subject','content','app_name'], '{{content}}', TRUE),
  ('system_health_alert',       'Security',  'System Health alert (staff)',         '{{subject}}', 'system_health_alert',       ARRAY['subject','content','app_name'], '{{content}}', TRUE)
ON CONFLICT (id) DO NOTHING;

-- ── 7. Founders launch gate: invited Legacy / Guardian Contacts ─────────
-- Until launch (migration 20261202130001) a sign-up needs the founders code.
-- A person invited as a Legacy or Guardian Contact has no code, so they
-- couldn't create the sign-in that accepting needs (fixes 6 and 11). The
-- sign-up page now sends the invite link's token as contact_invite_token;
-- it is let through only if it matches a live, unanswered invitation (same
-- SHA-256 hex hash as lib/contactLink.ts). The token is never kept on the
-- account. Everything else is the 12-02 function unchanged.
CREATE OR REPLACE FUNCTION public.enforce_launch_gate()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  g      public.launch_gate%ROWTYPE;
  found_ BOOLEAN;
  meta   JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  token  TEXT  := meta->>'launch_gate_token';
  cinv   TEXT  := meta->>'contact_invite_token';
BEGIN
  SELECT * INTO g FROM public.launch_gate WHERE id;
  found_ := FOUND;

  -- Never keep either token on the account, whatever happens next.
  IF token IS NOT NULL OR cinv IS NOT NULL THEN
    NEW.raw_user_meta_data := meta - 'launch_gate_token' - 'contact_invite_token';
  END IF;

  IF NOT found_ OR NOW() >= g.opens_at THEN
    RETURN NEW;
  END IF;

  IF token IS NOT NULL AND token = g.server_token THEN
    RETURN NEW;
  END IF;

  IF cinv ~ '^[0-9a-f]{64}$' AND EXISTS (
    SELECT 1 FROM public.contacts c
    WHERE c.invite_token_hash = encode(sha256(convert_to(cinv, 'UTF8')), 'hex')
      AND c.contact_type IN ('legacy', 'guardian')
      AND c.verification_status NOT IN ('declined', 'verified')
      AND (c.invite_token_expires_at IS NULL OR c.invite_token_expires_at > NOW())
  ) THEN
    RETURN NEW;
  END IF;

  IF LOWER(BTRIM(COALESCE(meta->>'invite_code', ''))) = LOWER(g.invite_code) THEN
    NEW.raw_user_meta_data := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb)
      || jsonb_build_object('invite_code', LOWER(g.invite_code));
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Only by invitation. Final Pass Down launches January 1, 2027.'
    USING ERRCODE = 'P0001', HINT = 'launch_gate';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enforce_launch_gate() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.enforce_launch_gate() TO service_role;
