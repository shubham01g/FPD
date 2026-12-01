-- Founders launch gate (2026-12-02).
--
-- Final Pass Down opens to the public on January 1, 2027 (midnight US
-- Eastern, the platform's default time zone). Until then a new account can
-- only be created with the founders invitation code. Without it the sign-up
-- is refused with "Only by invitation. Final Pass Down launches January 1,
-- 2027." Signing in to an existing account is not affected.
--
-- The check runs in the database, BEFORE INSERT on auth.users, because the
-- browser calls Supabase's signUp directly with the public anon key: a check
-- only in the form could be skipped by calling the API by hand.
--
-- What the trigger lets through before opens_at:
--   1. raw_user_meta_data.invite_code equal to launch_gate.invite_code
--      (case and surrounding spaces ignored; phones capitalise the first
--      letter). The code stays on the account's metadata as a record that
--      it came in as a founder.
--   2. raw_user_meta_data.launch_gate_token equal to launch_gate.server_token.
--      Only the edge function (service role) can read that token. It sends it
--      when an admin creates an account: admin invites, concierge staff and
--      Admin → Onboard user. The trigger removes the token before the row is
--      saved, so it never sits on anyone's account.
-- From opens_at on, everything is let through and the gate does nothing.
--
-- To change the code or the date later:
--   UPDATE public.launch_gate SET invite_code = '...', opens_at = '...';
-- To open early:  UPDATE public.launch_gate SET opens_at = NOW();
--
-- public.signup_gate(code) lets the sign-up page ask whether the gate is
-- open and whether a code is right, so it can show the message before
-- submitting. It never returns the code itself.
--
-- Re-runnable. Rollback:
--   DROP TRIGGER IF EXISTS enforce_launch_gate ON auth.users;
--   DROP FUNCTION IF EXISTS public.enforce_launch_gate();
--   DROP FUNCTION IF EXISTS public.signup_gate(TEXT);
--   DROP TABLE IF EXISTS public.launch_gate;

CREATE TABLE IF NOT EXISTS public.launch_gate (
  id            BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),  -- exactly one row
  invite_code   TEXT        NOT NULL,
  opens_at      TIMESTAMPTZ NOT NULL,
  server_token  TEXT        NOT NULL DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.launch_gate (id, invite_code, opens_at)
VALUES (TRUE, 'founders50', TIMESTAMPTZ '2027-01-01 00:00:00 America/New_York')
ON CONFLICT (id) DO NOTHING;

-- Server only. RLS on with no policies, and no grants to the public roles.
ALTER TABLE public.launch_gate ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.launch_gate FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.launch_gate TO service_role;

-- ── Sign-up page check ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.signup_gate(p_code TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  g    public.launch_gate%ROWTYPE;
  is_open BOOLEAN;
BEGIN
  SELECT * INTO g FROM public.launch_gate WHERE id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('open', TRUE, 'opens_at', NULL, 'code_ok', TRUE);
  END IF;
  is_open := NOW() >= g.opens_at;
  RETURN jsonb_build_object(
    'open',     is_open,
    'opens_at', g.opens_at,
    'code_ok',  is_open OR LOWER(BTRIM(COALESCE(p_code, ''))) = LOWER(g.invite_code)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.signup_gate(TEXT) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.signup_gate(TEXT) TO anon, authenticated, service_role;

-- ── The gate itself ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.enforce_launch_gate()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  g      public.launch_gate%ROWTYPE;
  found_ BOOLEAN;
  meta   JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  token  TEXT  := meta->>'launch_gate_token';
BEGIN
  SELECT * INTO g FROM public.launch_gate WHERE id;
  found_ := FOUND;

  -- Never keep the server token on the account, whatever happens next.
  IF token IS NOT NULL THEN
    NEW.raw_user_meta_data := meta - 'launch_gate_token';
  END IF;

  IF NOT found_ OR NOW() >= g.opens_at THEN
    RETURN NEW;
  END IF;

  IF token IS NOT NULL AND token = g.server_token THEN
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

DROP TRIGGER IF EXISTS enforce_launch_gate ON auth.users;
CREATE TRIGGER enforce_launch_gate
  BEFORE INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.enforce_launch_gate();
