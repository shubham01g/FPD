-- Commission tiers 10% / 15% / 20% (client list 2026-12-19, item 25), for
-- both the affiliate and the partner program. The volume thresholds don't
-- change:
--   affiliates: active referrals  <25 → tier 1 (10%), 25–74 → 2 (15%), 75+ → 3 (20%)
--   partners:   referred accounts ≤50 → tier 1 (10%), 51–100 → 2 (15%), 101+ → 3 (20%)
--
-- Owner decision 2026-12-19: everyone already in a program moves to the new
-- rate of their tier now. Nobody had earned a commission yet, so no earned
-- amount changes. Commissions already recorded keep their amounts.
--
-- The volume functions stay UPGRADE-ONLY with GREATEST, so a rate an admin
-- raises by hand later still stands (migration 057).

-- 1. New defaults.
ALTER TABLE public.affiliates ALTER COLUMN commission_rate SET DEFAULT 0.10;
ALTER TABLE public.partners   ALTER COLUMN commission_rate SET DEFAULT 0.10;

-- 2. Volume tiers at the new rates.
CREATE OR REPLACE FUNCTION public.apply_affiliate_volume_tier(p_affiliate UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_active INTEGER;
  v_tier   INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_active FROM public.affiliate_referrals
   WHERE affiliate_id = p_affiliate AND status = 'active';
  v_tier := CASE WHEN v_active >= 75 THEN 3 WHEN v_active >= 25 THEN 2 ELSE 1 END;

  UPDATE public.affiliates SET active_referrals = v_active WHERE id = p_affiliate;
  UPDATE public.affiliates
     SET tier = v_tier,
         commission_rate = GREATEST(commission_rate, CASE v_tier WHEN 3 THEN 0.20 WHEN 2 THEN 0.15 ELSE 0.10 END)
   WHERE id = p_affiliate AND tier < v_tier;
END; $$;

CREATE OR REPLACE FUNCTION public.apply_partner_volume_tier(p_partner UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_accounts INTEGER;
  v_tier     INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_accounts FROM public.partner_accounts WHERE partner_id = p_partner;
  v_tier := CASE WHEN v_accounts > 100 THEN 3 WHEN v_accounts > 50 THEN 2 ELSE 1 END;

  UPDATE public.partners
     SET tier = v_tier,
         commission_rate = GREATEST(commission_rate, CASE v_tier WHEN 3 THEN 0.20 WHEN 2 THEN 0.15 ELSE 0.10 END)
   WHERE id = p_partner AND tier < v_tier;
END; $$;

-- The original helper from 001 (not called by anything, kept in step).
CREATE OR REPLACE FUNCTION public.recalculate_affiliate_tier(affiliate_uuid UUID)
RETURNS VOID LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  active_count INTEGER;
  new_rate NUMERIC;
  new_tier INTEGER;
BEGIN
  SELECT COUNT(*) INTO active_count FROM public.affiliate_referrals
  WHERE affiliate_id = affiliate_uuid AND status = 'active';

  IF active_count >= 75 THEN new_tier := 3; new_rate := 0.20;
  ELSIF active_count >= 25 THEN new_tier := 2; new_rate := 0.15;
  ELSE new_tier := 1; new_rate := 0.10; END IF;

  UPDATE public.affiliates SET tier = new_tier, commission_rate = new_rate,
    active_referrals = active_count WHERE id = affiliate_uuid;
END; $$;

-- 3. Everyone moves to their tier's new rate (owner decision).
UPDATE public.affiliates
   SET commission_rate = CASE tier WHEN 3 THEN 0.20 WHEN 2 THEN 0.15 ELSE 0.10 END;
UPDATE public.partners
   SET commission_rate = CASE tier WHEN 3 THEN 0.20 WHEN 2 THEN 0.15 ELSE 0.10 END;
-- Open referrals carry a copy of the rate; keep it in step.
UPDATE public.affiliate_referrals r
   SET commission_rate = a.commission_rate
  FROM public.affiliates a
 WHERE r.affiliate_id = a.id AND r.commission_rate <> a.commission_rate;
