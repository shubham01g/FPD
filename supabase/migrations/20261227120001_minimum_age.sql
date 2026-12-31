-- 18 or older only (client 2026-12-27).
--
-- The sign-up form asks for a date of birth and refuses anyone under 18. The
-- browser calls Supabase's signUp directly, so the database refuses too.
-- A sign-up with no (or an unreadable) date is let through here: accounts made
-- by an admin, a partner or Vital Clone don't carry one, and the Didit ID check
-- reads the date from the document. Existing accounts are not touched.
--
-- Re-runnable. Rollback:
--   DROP TRIGGER IF EXISTS enforce_minimum_age ON auth.users;
--   DROP FUNCTION IF EXISTS public.enforce_minimum_age();

CREATE OR REPLACE FUNCTION public.enforce_minimum_age()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  born DATE;
BEGIN
  BEGIN
    born := NULLIF(BTRIM(NEW.raw_user_meta_data->>'birthdate'), '')::date;
  EXCEPTION WHEN OTHERS THEN
    born := NULL;
  END;
  -- A day of slack: the visitor's calendar can be a day ahead of the server's.
  IF born IS NOT NULL AND born > ((CURRENT_DATE + 1) - INTERVAL '18 years')::date THEN
    RAISE EXCEPTION 'You must be 18 or older to use Final Pass Down.'
      USING ERRCODE = 'P0001', HINT = 'minimum_age';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enforce_minimum_age() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.enforce_minimum_age() TO service_role;

DROP TRIGGER IF EXISTS enforce_minimum_age ON auth.users;
CREATE TRIGGER enforce_minimum_age
  BEFORE INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.enforce_minimum_age();
