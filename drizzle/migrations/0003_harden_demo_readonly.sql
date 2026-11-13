REVOKE SELECT ON public.organizations FROM authenticated;
GRANT SELECT (id, name, kind, parent_id, is_demo, is_test, expires_at, status, sep_tenant_id, api_mode, mfa_required, contact_email, created_at) ON public.organizations TO authenticated;
CREATE OR REPLACE FUNCTION public.get_ingest_token(_org uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select ingest_token from organizations where id = _org and public.can_manage_org(auth.uid(), _org)
$$;
REVOKE EXECUTE ON FUNCTION public.get_ingest_token(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_ingest_token(uuid) TO authenticated;
DROP POLICY IF EXISTS "view memberships" ON public.memberships;
CREATE POLICY "view memberships" ON public.memberships FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_org_role(auth.uid(), org_id, ARRAY['admin','operator','viewer','auditor']::public.org_role[]));