-- Admin › Analytics matches the Figma design (client change list 2026-12-03,
-- item 11). Two things the panels need that didn't exist:
--
-- 1. Optional profile fields for the Top 10 States / Top 10 Cities and
--    Relationship Status panels. Members fill them in Account Settings, like
--    gender and country (migration 020); every panel counts only the members
--    who answered. Members already update their own users row; these columns
--    are not guarded by guard_user_protected_columns, which is intended.
--
-- 2. Two aggregate functions the analytics route calls, so the totals are
--    computed in the database (exact at any size) instead of in the edge
--    function from row dumps. Service role only.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS state               TEXT,
  ADD COLUMN IF NOT EXISTS city                TEXT,
  ADD COLUMN IF NOT EXISTS relationship_status TEXT;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_relationship_status_check') THEN
    ALTER TABLE public.users ADD CONSTRAINT users_relationship_status_check
      CHECK (relationship_status IS NULL OR relationship_status IN
        ('married_partnered', 'single', 'divorced_separated', 'widowed', 'prefer_not_to_say'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_state_len_check') THEN
    ALTER TABLE public.users ADD CONSTRAINT users_state_len_check CHECK (state IS NULL OR char_length(state) <= 80);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_city_len_check') THEN
    ALTER TABLE public.users ADD CONSTRAINT users_city_len_check CHECK (city IS NULL OR char_length(city) <= 120);
  END IF;
END $$;

-- Vault Completion Score: for every member (not admins, not deceased), how
-- many of the ten core vault areas hold at least one record. Returns how many
-- members have each count (0–10).
CREATE OR REPLACE FUNCTION public.admin_vault_completion()
RETURNS TABLE (filled INTEGER, members BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH per_user AS (
    SELECT u.id,
        (EXISTS (SELECT 1 FROM contacts c WHERE c.owner_user_id = u.id AND c.contact_type = 'legacy'))::int
      + (EXISTS (SELECT 1 FROM final_wishes x WHERE x.user_id = u.id)
         OR EXISTS (SELECT 1 FROM wills_trusts x WHERE x.user_id = u.id)
         OR EXISTS (SELECT 1 FROM funeral_plans x WHERE x.user_id = u.id))::int
      + (EXISTS (SELECT 1 FROM medical_emergency_info x WHERE x.user_id = u.id)
         OR EXISTS (SELECT 1 FROM medications x WHERE x.user_id = u.id)
         OR EXISTS (SELECT 1 FROM allergies x WHERE x.user_id = u.id))::int
      + (EXISTS (SELECT 1 FROM financial_records x WHERE x.user_id = u.id))::int
      + (EXISTS (SELECT 1 FROM vault_documents x WHERE x.user_id = u.id))::int
      + (EXISTS (SELECT 1 FROM password_vault x WHERE x.user_id = u.id)
         OR EXISTS (SELECT 1 FROM digital_assets x WHERE x.user_id = u.id))::int
      + (EXISTS (SELECT 1 FROM real_estate x WHERE x.user_id = u.id)
         OR EXISTS (SELECT 1 FROM vehicles x WHERE x.user_id = u.id))::int
      + (EXISTS (SELECT 1 FROM messages_to_loved_ones x WHERE x.user_id = u.id))::int
      + (EXISTS (SELECT 1 FROM memories x WHERE x.user_id = u.id))::int
      + (EXISTS (SELECT 1 FROM family_friends x WHERE x.owner_user_id = u.id))::int
        AS filled
    FROM users u
    WHERE NOT u.is_admin AND u.deceased_at IS NULL
  )
  SELECT filled, COUNT(*)::bigint FROM per_user GROUP BY filled ORDER BY filled;
$$;

-- Monthly Engagement: for each of the last p_months calendar months, the
-- average daily active members (distinct members per day, averaged over the
-- days of the month so far) and the monthly active members.
CREATE OR REPLACE FUNCTION public.admin_engagement_monthly(p_months INTEGER DEFAULT 6)
RETURNS TABLE (month TEXT, avg_dau NUMERIC, mau BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH months AS (
    SELECT generate_series(
      date_trunc('month', NOW()) - make_interval(months => GREATEST(1, LEAST(p_months, 24)) - 1),
      date_trunc('month', NOW()), INTERVAL '1 month') AS m
  ),
  daily AS (
    SELECT date_trunc('day', e.created_at) AS d, e.user_id
    FROM app_events e
    WHERE e.created_at >= (SELECT MIN(m) FROM months)
    GROUP BY 1, 2
  )
  SELECT to_char(mo.m, 'YYYY-MM'),
         ROUND(
           (SELECT COUNT(*) FROM daily WHERE date_trunc('month', daily.d) = mo.m)::numeric
           / GREATEST(1, CASE WHEN mo.m = date_trunc('month', NOW())
                              THEN EXTRACT(DAY FROM NOW())
                              ELSE EXTRACT(DAY FROM (mo.m + INTERVAL '1 month' - INTERVAL '1 day')) END), 1),
         (SELECT COUNT(DISTINCT user_id) FROM daily WHERE date_trunc('month', daily.d) = mo.m)
  FROM months mo
  ORDER BY mo.m;
$$;

REVOKE ALL ON FUNCTION public.admin_vault_completion() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_engagement_monthly(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_vault_completion() TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_engagement_monthly(INTEGER) TO service_role;
