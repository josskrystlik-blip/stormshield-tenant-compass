CREATE OR REPLACE FUNCTION public.expire_test_tenants() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  UPDATE public.organizations SET status = 'suspended'
   WHERE is_test AND status = 'active' AND expires_at IS NOT NULL AND expires_at <= now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.expire_test_tenants() FROM PUBLIC, anon, authenticated;
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('expire-test-tenants', '15 * * * *', 'select public.expire_test_tenants()');