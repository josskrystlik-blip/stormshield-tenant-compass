ALTER TABLE public.sep_keys ADD COLUMN IF NOT EXISTS rotation_days integer CHECK (rotation_days IS NULL OR rotation_days BETWEEN 7 AND 730);
ALTER TABLE public.sep_keys ADD COLUMN IF NOT EXISTS rotated_at timestamptz;
UPDATE public.sep_keys SET rotated_at = created_at WHERE rotated_at IS NULL;
ALTER TABLE public.sep_keys ALTER COLUMN rotated_at SET DEFAULT now();

CREATE OR REPLACE FUNCTION public.rotate_ingest_token(_org uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE tok text;
BEGIN
  IF NOT public.can_manage_org(auth.uid(), _org) THEN RAISE EXCEPTION 'Forbidden'; END IF;
  tok := encode(extensions.gen_random_bytes(24), 'hex');
  UPDATE public.organizations SET ingest_token = tok WHERE id = _org;
  INSERT INTO public.audit_log(org_id, actor_id, actor_email, action, details)
  VALUES (_org, auth.uid(), auth.jwt() ->> 'email', 'ingest_token.rotate', '{}'::jsonb);
  RETURN tok;
END $$;
REVOKE EXECUTE ON FUNCTION public.rotate_ingest_token(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rotate_ingest_token(uuid) TO authenticated;