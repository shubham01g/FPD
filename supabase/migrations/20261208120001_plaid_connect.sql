-- Plaid "Connect your bank" (2026-12-08). Optional: members can still type
-- every account by hand, exactly as before.
--
-- How it fits together:
--   plaid_items       one row per bank connection (a Plaid "Item"). Holds
--                     the Plaid access token, AES-GCM encrypted by the
--                     server. RLS on with NO policies, so only the service
--                     role (the edge function) can read or write it; the
--                     browser sees connections only through
--                     GET /account/plaid/status, which never returns tokens.
--   plaid_consents    the clickwrap a member accepts before connecting,
--                     kept with the exact wording (same shape as
--                     vital_clone_consents). Server writes, owner reads.
--   financial_records each linked account becomes an ordinary row here, so
--                     Financial Records, exports and the Access Portal show
--                     it with no new release logic. New columns mark where
--                     it came from and when its balance was taken.
--   section 'debts'   new "Debts & Loans" tab for credit cards, mortgages
--                     and loans, linked or typed in.
--
-- guard_plaid_managed_columns keeps the browser from forging a linked row or
-- changing the figures Plaid supplied. auth.uid() is NULL for the service
-- role, so the server is unaffected (same pattern as
-- guard_user_protected_columns in 20261025120001).
--
-- Re-runnable.
-- Rollback:
--   DROP TRIGGER IF EXISTS trg_financial_records_guard_plaid ON public.financial_records;
--   DROP FUNCTION IF EXISTS public.guard_plaid_managed_columns();
--   ALTER TABLE public.financial_records DROP COLUMN IF EXISTS source,
--     DROP COLUMN IF EXISTS plaid_item_id, DROP COLUMN IF EXISTS plaid_account_id,
--     DROP COLUMN IF EXISTS balance_as_of;
--   (restore the old section CHECK after moving any 'debts' rows)
--   DROP TABLE IF EXISTS public.plaid_consents, public.plaid_items;

-- ── plaid_items ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.plaid_items (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  item_id                 TEXT NOT NULL UNIQUE,
  access_token_encrypted  TEXT,           -- NULL once the Item is removed at Plaid
  env                     TEXT NOT NULL CHECK (env IN ('sandbox','production')),
  institution_id          TEXT,
  institution_name        TEXT,
  status                  TEXT NOT NULL DEFAULT 'active'
                          CHECK (status IN ('active','login_required','expiring','revoked','removed')),
  error_code              TEXT,
  new_accounts_available  BOOLEAN NOT NULL DEFAULT FALSE,
  known_account_ids       TEXT[] NOT NULL DEFAULT '{}',  -- accounts already turned into rows
  consent_id              UUID,
  last_refreshed_at       TIMESTAMPTZ,
  removed_at              TIMESTAMPTZ,
  removed_reason          TEXT,           -- member | deceased | account_deleted | revoked
  remove_pending          BOOLEAN NOT NULL DEFAULT FALSE, -- /item/remove failed; retried by cron
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_plaid_items_user ON public.plaid_items(user_id);
CREATE INDEX IF NOT EXISTS idx_plaid_items_remove_pending ON public.plaid_items(remove_pending) WHERE remove_pending;

ALTER TABLE public.plaid_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plaid_items FROM anon, authenticated;

DROP TRIGGER IF EXISTS trg_plaid_items_updated ON public.plaid_items;
CREATE TRIGGER trg_plaid_items_updated BEFORE UPDATE ON public.plaid_items
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ── plaid_consents ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.plaid_consents (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  version         TEXT NOT NULL,
  agreement_text  TEXT NOT NULL,
  accepted_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address      TEXT,
  user_agent      TEXT,
  UNIQUE (user_id, version)
);

ALTER TABLE public.plaid_consents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS plaid_consents_own_read ON public.plaid_consents;
CREATE POLICY plaid_consents_own_read ON public.plaid_consents
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE INSERT, UPDATE, DELETE ON public.plaid_consents FROM anon, authenticated;

-- ── financial_records: where a row came from ────────────────────────────
ALTER TABLE public.financial_records
  ADD COLUMN IF NOT EXISTS source           TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS plaid_item_id    UUID REFERENCES public.plaid_items(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS plaid_account_id TEXT,
  ADD COLUMN IF NOT EXISTS balance_as_of    TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'public.financial_records'::regclass
                   AND conname = 'financial_records_source_check') THEN
    ALTER TABLE public.financial_records
      ADD CONSTRAINT financial_records_source_check CHECK (source IN ('manual','plaid'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_financial_records_plaid_account
  ON public.financial_records(user_id, plaid_account_id)
  WHERE plaid_account_id IS NOT NULL;

-- ── financial_records: new 'debts' section ──────────────────────────────
-- The original CHECK was unnamed inline, so find it by what it checks.
DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.financial_records'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%section%'
  LOOP
    EXECUTE format('ALTER TABLE public.financial_records DROP CONSTRAINT %I', c.conname);
  END LOOP;
  ALTER TABLE public.financial_records
    ADD CONSTRAINT financial_records_section_check
    CHECK (section IN ('insurance','personal','portfolios','retirement','taxes','business','debts'));
END $$;

-- ── Guard: the browser can't forge or edit Plaid-supplied figures ───────
-- Members may still rename a linked account and edit beneficiary, contact,
-- notes and attachments. The balance, bank, account number and Plaid
-- details are put back to what the server last wrote.
CREATE OR REPLACE FUNCTION public.guard_plaid_managed_columns()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  managed TEXT[] := ARRAY['plaid','balance','value','bank','institution','lender','accountNum'];
  kept    JSONB;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.source           := 'manual';
    NEW.plaid_item_id    := NULL;
    NEW.plaid_account_id := NULL;
    NEW.balance_as_of    := NULL;
    NEW.details          := COALESCE(NEW.details, '{}'::jsonb) - 'plaid';
    RETURN NEW;
  END IF;

  NEW.source           := OLD.source;
  NEW.plaid_item_id    := OLD.plaid_item_id;
  NEW.plaid_account_id := OLD.plaid_account_id;
  NEW.balance_as_of    := OLD.balance_as_of;

  IF OLD.source = 'plaid' THEN
    NEW.section               := OLD.section;
    NEW.institution           := OLD.institution;
    NEW.account_number_masked := OLD.account_number_masked;
    NEW.amount                := OLD.amount;
    SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb) INTO kept
      FROM jsonb_each(COALESCE(OLD.details, '{}'::jsonb)) WHERE key = ANY(managed);
    NEW.details := (COALESCE(NEW.details, '{}'::jsonb) - managed) || kept;
  ELSE
    NEW.details := COALESCE(NEW.details, '{}'::jsonb) - 'plaid';
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_financial_records_guard_plaid ON public.financial_records;
CREATE TRIGGER trg_financial_records_guard_plaid
  BEFORE INSERT OR UPDATE ON public.financial_records
  FOR EACH ROW EXECUTE FUNCTION public.guard_plaid_managed_columns();
