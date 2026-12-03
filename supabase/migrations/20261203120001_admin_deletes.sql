-- Admin delete buttons (client change list 2026-12-03).
--
-- Deleting an affiliate or a partner keeps the money records: commission rows
-- stay (unlinked, with the name kept as text) for tax and accounting, and
-- payouts are untouched (they point at the recipient's user account, not the
-- affiliate/partner row). Before this, both commission ledgers cascaded and a
-- delete would have erased paid history.
--
-- A partner's white-label configs are unlinked instead of blocking the delete.
--
-- create_commission_payouts() JOINs affiliates/partners, so an unlinked row is
-- never paid out again; the totals functions filter by id and ignore it.

-- ── Affiliate commissions ───────────────────────────────────────────────
ALTER TABLE public.affiliate_commissions ADD COLUMN IF NOT EXISTS affiliate_name TEXT;

-- An affiliate's name lives on its user account.
UPDATE public.affiliate_commissions c
SET affiliate_name = COALESCE(NULLIF(btrim(u.full_name), ''), u.email, a.referral_code)
FROM public.affiliates a LEFT JOIN public.users u ON u.id = a.user_id
WHERE a.id = c.affiliate_id AND c.affiliate_name IS NULL;

ALTER TABLE public.affiliate_commissions ALTER COLUMN affiliate_id DROP NOT NULL;
ALTER TABLE public.affiliate_commissions DROP CONSTRAINT IF EXISTS affiliate_commissions_affiliate_id_fkey;
ALTER TABLE public.affiliate_commissions
  ADD CONSTRAINT affiliate_commissions_affiliate_id_fkey
  FOREIGN KEY (affiliate_id) REFERENCES public.affiliates(id) ON DELETE SET NULL;

-- ── Partner commissions ─────────────────────────────────────────────────
ALTER TABLE public.partner_commissions ADD COLUMN IF NOT EXISTS partner_name TEXT;

UPDATE public.partner_commissions c
SET partner_name = COALESCE(NULLIF(btrim(p.organization_name), ''), p.contact_email)
FROM public.partners p
WHERE p.id = c.partner_id AND c.partner_name IS NULL;

ALTER TABLE public.partner_commissions ALTER COLUMN partner_id DROP NOT NULL;
ALTER TABLE public.partner_commissions DROP CONSTRAINT IF EXISTS partner_commissions_partner_id_fkey;
ALTER TABLE public.partner_commissions
  ADD CONSTRAINT partner_commissions_partner_id_fkey
  FOREIGN KEY (partner_id) REFERENCES public.partners(id) ON DELETE SET NULL;

-- ── White-label configs ─────────────────────────────────────────────────
ALTER TABLE public.white_label_configs DROP CONSTRAINT IF EXISTS white_label_configs_partner_id_fkey;
ALTER TABLE public.white_label_configs
  ADD CONSTRAINT white_label_configs_partner_id_fkey
  FOREIGN KEY (partner_id) REFERENCES public.partners(id) ON DELETE SET NULL;

-- New commission rows keep the name too, so a later delete loses nothing.
CREATE OR REPLACE FUNCTION public.stamp_commission_owner_name()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'affiliate_commissions' THEN
    IF NEW.affiliate_name IS NULL AND NEW.affiliate_id IS NOT NULL THEN
      SELECT COALESCE(NULLIF(btrim(u.full_name), ''), u.email, a.referral_code) INTO NEW.affiliate_name
      FROM public.affiliates a LEFT JOIN public.users u ON u.id = a.user_id
      WHERE a.id = NEW.affiliate_id;
    END IF;
  ELSE
    IF NEW.partner_name IS NULL AND NEW.partner_id IS NOT NULL THEN
      SELECT COALESCE(NULLIF(btrim(organization_name), ''), contact_email) INTO NEW.partner_name
      FROM public.partners WHERE id = NEW.partner_id;
    END IF;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS affiliate_commissions_owner_name ON public.affiliate_commissions;
CREATE TRIGGER affiliate_commissions_owner_name BEFORE INSERT ON public.affiliate_commissions
  FOR EACH ROW EXECUTE FUNCTION public.stamp_commission_owner_name();

DROP TRIGGER IF EXISTS partner_commissions_owner_name ON public.partner_commissions;
CREATE TRIGGER partner_commissions_owner_name BEFORE INSERT ON public.partner_commissions
  FOR EACH ROW EXECUTE FUNCTION public.stamp_commission_owner_name();
