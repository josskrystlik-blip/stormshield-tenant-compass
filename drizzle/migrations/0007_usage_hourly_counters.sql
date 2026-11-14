CREATE TABLE public.usage_counters (org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE, bucket timestamptz NOT NULL, module text NOT NULL, operation text NOT NULL, outcome text NOT NULL CHECK (outcome IN ('success','failure','unknown')), metric text NOT NULL CHECK (metric IN ('logs','operations','legacy')), count bigint NOT NULL DEFAULT 0 CHECK(count >= 0), last_received_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(org_id,bucket,module,operation,outcome,metric));
GRANT SELECT ON public.usage_counters TO authenticated;
GRANT ALL ON public.usage_counters TO service_role;
ALTER TABLE public.usage_counters ENABLE ROW LEVEL SECURITY;
CREATE POLICY "view tenant counters" ON public.usage_counters FOR SELECT TO authenticated USING(public.can_view_org(auth.uid(),org_id));
CREATE TABLE public.usage_receipts (org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE, fingerprint text NOT NULL, expires_at timestamptz NOT NULL, PRIMARY KEY(org_id,fingerprint));
GRANT ALL ON public.usage_receipts TO service_role;
ALTER TABLE public.usage_receipts ENABLE ROW LEVEL SECURITY;
CREATE INDEX usage_receipts_expiry ON public.usage_receipts(expires_at);
INSERT INTO public.usage_counters(org_id,bucket,module,operation,outcome,metric,count,last_received_at) SELECT org_id,date_trunc('hour',occurred_at),coalesce(module,'unknown'),operation,CASE WHEN outcome IN ('success','failure') THEN outcome ELSE 'unknown' END,'legacy',count(*),max(occurred_at) FROM public.usage_events GROUP BY 1,2,3,4,5;
COMMENT ON TABLE public.usage_events IS 'DEPRECATED: replaced by usage_counters; historical events retained pending explicit purge. No new application reads or writes.';
CREATE OR REPLACE FUNCTION public.record_usage_counters(_org uuid,_token text,_events jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e jsonb; n integer := 0; inserted integer; ts timestamptz; received timestamptz := clock_timestamp();
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.organizations WHERE id=_org AND ingest_token=_token AND status='active') THEN RAISE EXCEPTION 'Unauthorized or inactive tenant'; END IF;
 IF jsonb_typeof(_events) <> 'array' OR jsonb_array_length(_events)>5000 THEN RAISE EXCEPTION 'Invalid batch'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_org::text,0));
 DELETE FROM public.usage_receipts WHERE org_id=_org AND expires_at < received;
 FOR e IN SELECT value FROM jsonb_array_elements(_events) LOOP
  IF (e->>'fingerprint') !~ '^[a-f0-9]{64}$' OR length(e->>'operation')>64 OR length(e->>'module')>32 THEN RAISE EXCEPTION 'Invalid event'; END IF;
  ts := date_trunc('hour',(e->>'occurred_at')::timestamptz);
  INSERT INTO public.usage_receipts VALUES(_org,e->>'fingerprint',received+interval '48 hours') ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  IF inserted=1 THEN
   n:=n+1;
   INSERT INTO public.usage_counters VALUES(_org,ts,e->>'module',e->>'operation',e->>'outcome','logs',1,received) ON CONFLICT(org_id,bucket,module,operation,outcome,metric) DO UPDATE SET count=usage_counters.count+1,last_received_at=received;
  END IF;
  IF e->>'operation_fingerprint' IS NOT NULL THEN
   IF (e->>'operation_fingerprint') !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invalid operation fingerprint'; END IF;
   INSERT INTO public.usage_receipts VALUES(_org,e->>'operation_fingerprint',received+interval '48 hours') ON CONFLICT DO NOTHING;
   GET DIAGNOSTICS inserted = ROW_COUNT;
   IF inserted=1 THEN
    INSERT INTO public.usage_counters VALUES(_org,ts,e->>'module',e->>'operation',e->>'outcome','operations',1,received) ON CONFLICT(org_id,bucket,module,operation,outcome,metric) DO UPDATE SET count=usage_counters.count+1,last_received_at=received;
   END IF;
  END IF;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.record_usage_counters(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_usage_counters(uuid,text,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.purge_usage_receipts() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ DELETE FROM public.usage_receipts WHERE expires_at < now(); $$;
REVOKE ALL ON FUNCTION public.purge_usage_receipts() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.purge_usage_receipts() TO service_role;
SELECT cron.schedule('purge-usage-receipts','45 * * * *','SELECT public.purge_usage_receipts()');