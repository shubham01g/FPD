-- The language a person chose, kept on their account (client 12-30, item 2).
--
-- The website keeps the choice in the browser. Emails are written by the
-- server, so it has to be on the account too, and it follows the person to
-- another device. NULL = never chosen: English emails, exactly as before.
-- Members change their own row (RLS "users_own_data").
--
-- Re-runnable. Rollback:
--   DROP TRIGGER IF EXISTS users_language_from_signup ON public.users;
--   DROP FUNCTION IF EXISTS public.users_language_from_signup();
--   DROP TRIGGER IF EXISTS users_language_to_auth ON public.users;
--   DROP FUNCTION IF EXISTS public.users_language_to_auth();
--   ALTER TABLE public.users DROP COLUMN IF EXISTS language;

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS language TEXT;
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_language_format;
ALTER TABLE public.users ADD CONSTRAINT users_language_format CHECK (language ~ '^[a-z]{2,3}(-[A-Za-z]{2,4})?$');
COMMENT ON COLUMN public.users.language IS 'Language chosen on the website (es, zh-Hans…); emails are sent in it. NULL = English.';

-- A new account starts with the language the sign-up page was in, so its very
-- first email is already right. Anything unexpected is ignored: it must never
-- stop someone from signing up.
CREATE OR REPLACE FUNCTION public.users_language_from_signup()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_lang TEXT;
BEGIN
  IF NEW.language IS NULL THEN
    SELECT raw_user_meta_data->>'language' INTO v_lang FROM auth.users WHERE id = NEW.id;
    IF v_lang ~ '^[a-z]{2,3}(-[A-Za-z]{2,4})?$' THEN NEW.language := v_lang; END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.users_language_from_signup() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.users_language_from_signup() TO service_role;

DROP TRIGGER IF EXISTS users_language_from_signup ON public.users;
CREATE TRIGGER users_language_from_signup
  BEFORE INSERT ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.users_language_from_signup();

-- Supabase itself writes the sign-in emails (confirm address, reset password)
-- and only sees the sign-in record, so a later change is copied there. If that
-- fails the choice is still saved.
CREATE OR REPLACE FUNCTION public.users_language_to_auth()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE auth.users
     SET raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('language', NEW.language)
   WHERE id = NEW.id;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.users_language_to_auth() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.users_language_to_auth() TO service_role;

DROP TRIGGER IF EXISTS users_language_to_auth ON public.users;
CREATE TRIGGER users_language_to_auth
  AFTER UPDATE OF language ON public.users
  FOR EACH ROW WHEN (NEW.language IS DISTINCT FROM OLD.language)
  EXECUTE FUNCTION public.users_language_to_auth();
