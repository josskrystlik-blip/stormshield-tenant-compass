CREATE TABLE public.profiles (
 id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 username text NOT NULL DEFAULT '',
 partner_name text NOT NULL DEFAULT '',
 partner_org_id uuid REFERENCES public.organizations(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read own profile" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid());
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE platform_id uuid;
BEGIN
 INSERT INTO public.memberships(user_id,org_id,role,email)
 SELECT new.id,i.org_id,i.role,new.email FROM public.invitations i
 WHERE lower(i.email)=lower(new.email) AND i.accepted_at IS NULL ON CONFLICT DO NOTHING;
 UPDATE public.invitations SET accepted_at=now() WHERE lower(email)=lower(new.email) AND accepted_at IS NULL;
 -- Public partner signups never participate in platform-admin bootstrap.
 IF coalesce(new.raw_user_meta_data->>'partner_name','') <> '' THEN RETURN new; END IF;
 SELECT id INTO platform_id FROM public.organizations WHERE kind='platform' LIMIT 1;
 IF platform_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.memberships WHERE org_id=platform_id) THEN
 INSERT INTO public.memberships(user_id,org_id,role,email) VALUES(new.id,platform_id,'admin',new.email) ON CONFLICT DO NOTHING;
 END IF;
 RETURN new;
END $$;
CREATE OR REPLACE FUNCTION public.handle_partner_signup() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.profiles%ROWTYPE; platform_id uuid; partner_id uuid; partner_label text; user_label text;
BEGIN
 IF TG_OP='INSERT' THEN
  partner_label := btrim(coalesce(new.raw_user_meta_data->>'partner_name',''));
  user_label := btrim(coalesce(new.raw_user_meta_data->>'username',''));
  IF partner_label <> '' AND (length(partner_label)>120 OR length(user_label)<1 OR length(user_label)>80) THEN
   RAISE EXCEPTION 'Invalid partner profile';
  END IF;
  INSERT INTO public.profiles(id,username,partner_name) VALUES(new.id,left(user_label,80),partner_label) ON CONFLICT DO NOTHING;
 END IF;
 IF new.email_confirmed_at IS NULL THEN RETURN new; END IF;
 SELECT * INTO p FROM public.profiles WHERE id=new.id FOR UPDATE;
 IF NOT FOUND OR p.partner_name='' OR p.partner_org_id IS NOT NULL THEN RETURN new; END IF;
 -- Invitations take priority: an invited user does not get an unrelated partner.
 IF EXISTS(SELECT 1 FROM public.memberships WHERE user_id=new.id) THEN RETURN new; END IF;
 SELECT id INTO platform_id FROM public.organizations WHERE kind='platform' ORDER BY created_at LIMIT 1;
 IF platform_id IS NULL THEN RAISE EXCEPTION 'Platform not configured'; END IF;
 INSERT INTO public.organizations(name,kind,parent_id,api_mode,contact_email)
 VALUES(p.partner_name,'partner',platform_id,'mock',new.email) RETURNING id INTO partner_id;
 INSERT INTO public.memberships(user_id,org_id,role,email) VALUES(new.id,partner_id,'admin',new.email);
 UPDATE public.profiles SET partner_org_id=partner_id WHERE id=new.id;
 RETURN new;
END $$;
REVOKE ALL ON FUNCTION public.handle_partner_signup() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER on_partner_signup AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_partner_signup();