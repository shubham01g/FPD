-- Copy of supabase/migrations/20261204150001_fix_secret_vault_path_null.sql for the paste-in workflow.
-- APPLIED to production on 2026-12-06 (verified: normal file -> false, Secret Vault file -> true; a member upload passes the storage policy).

-- Fix: every vault-documents upload was refused with
-- "new row violates row-level security policy".
--
-- Migration 049 (20261107140001_secret_vault_pin) added the RESTRICTIVE
-- storage policy secret_vault_files_server_only:
--     bucket_id <> 'vault-documents' OR NOT public.is_secret_vault_path(name)
--
-- is_secret_vault_path() compared (storage.foldername(name))[2] = 'secret'.
-- An ordinary vault file is stored as "<uid>/<uuid>-<file name>", one folder
-- deep, so element [2] is NULL and the comparison is NULL, not FALSE. With
-- no matching vault_documents row the whole function returned NULL,
-- NOT NULL is NULL, and a restrictive policy that is not TRUE refuses the
-- row. So every upload from the File Cabinet, Life Records and the other
-- attachment fields failed, and signing links to such files was refused too.
--
-- The function now always returns TRUE or FALSE. What counts as a Secret
-- Vault file is unchanged: anything under "<uid>/secret/", or any object a
-- vault_documents row with category 'secret' points at.
--
-- Idempotent.

CREATE OR REPLACE FUNCTION public.is_secret_vault_path(p_name TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((storage.foldername(p_name))[2] = 'secret', FALSE)
      OR EXISTS (SELECT 1 FROM public.vault_documents d
                  WHERE d.file_path = p_name AND d.category = 'secret');
$$;
REVOKE EXECUTE ON FUNCTION public.is_secret_vault_path(TEXT) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.is_secret_vault_path(TEXT) TO authenticated, service_role;
