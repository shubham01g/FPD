-- Client call list 2026-12-19 (items 1–19).
--   1. contacts.priority: the member chooses the primary Legacy Contact and the
--      order after it (item 9).
--   2. identity_schedule: the date of each member's next monthly face check,
--      drawn at random so nobody can predict it (item 2). Server only.
--   3. identity_verifications.purpose 'periodic' (that monthly check).
--   4. legacy_claims.opened_by: a claim a Legacy Contact starts from
--      "Shared with me" (item 15) does not freeze the account until approved.

-- ── 1. Contact order ───────────────────────────────────────────────────
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS priority INTEGER;

-- Today's order is the order they were added in: oldest = primary.
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY owner_user_id, contact_type ORDER BY created_at, id) AS n
    FROM public.contacts
)
UPDATE public.contacts c SET priority = r.n FROM ranked r WHERE c.id = r.id AND c.priority IS NULL;

-- A new contact goes to the end of its type's list.
CREATE OR REPLACE FUNCTION public.contacts_set_priority()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.priority IS NULL THEN
    SELECT COALESCE(MAX(priority), 0) + 1 INTO NEW.priority
      FROM public.contacts
     WHERE owner_user_id = NEW.owner_user_id AND contact_type = NEW.contact_type;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS contacts_set_priority ON public.contacts;
CREATE TRIGGER contacts_set_priority BEFORE INSERT ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.contacts_set_priority();

CREATE INDEX IF NOT EXISTS idx_contacts_owner_priority ON public.contacts(owner_user_id, contact_type, priority);

-- ── 2. Monthly face check schedule ─────────────────────────────────────
-- RLS on and no policies: only the server (service role) reads or writes it,
-- so a member can never look up the date of their next check.
CREATE TABLE IF NOT EXISTS public.identity_schedule (
  user_id          UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  next_check_at    TIMESTAMPTZ NOT NULL,
  last_verified_at TIMESTAMPTZ,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.identity_schedule ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.identity_schedule FROM anon, authenticated;

-- ── 3. Didit purpose 'periodic' ─────────────────────────────────────────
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
  CHECK (purpose IN ('settings','emergency_recovery','contact_invite','onboarding','periodic'));

-- ── 4. Who opened a claim ───────────────────────────────────────────────
ALTER TABLE public.legacy_claims ADD COLUMN IF NOT EXISTS opened_by TEXT NOT NULL DEFAULT 'admin';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'legacy_claims_opened_by_check') THEN
    ALTER TABLE public.legacy_claims ADD CONSTRAINT legacy_claims_opened_by_check CHECK (opened_by IN ('admin','contact'));
  END IF;
END $$;
