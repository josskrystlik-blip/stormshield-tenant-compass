
create type public.org_kind as enum ('platform','partner','customer');
create type public.org_role as enum ('admin','operator','viewer','auditor');
create type public.api_mode as enum ('mock','live');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind public.org_kind not null,
  parent_id uuid references public.organizations(id) on delete cascade,
  is_demo boolean not null default false,
  is_test boolean not null default false,
  expires_at timestamptz,
  status text not null default 'active',
  sep_tenant_id uuid,
  api_mode public.api_mode not null default 'mock',
  mfa_required boolean not null default false,
  contact_email text,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.organizations to authenticated;
grant all on public.organizations to service_role;
alter table public.organizations enable row level security;

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  org_id uuid not null references public.organizations(id) on delete cascade,
  role public.org_role not null default 'viewer',
  email text,
  created_at timestamptz not null default now(),
  unique (user_id, org_id)
);
grant select, insert, update, delete on public.memberships to authenticated;
grant all on public.memberships to service_role;
alter table public.memberships enable row level security;

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  email text not null,
  role public.org_role not null default 'admin',
  invited_by uuid,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.invitations to authenticated;
grant all on public.invitations to service_role;
alter table public.invitations enable row level security;

create table public.sep_keys (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  module text not null,
  display_name text not null,
  algorithm text not null,
  key_length int,
  status text not null default 'active',
  usages text[] not null default '{}',
  version_count int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.sep_keys to authenticated;
grant all on public.sep_keys to service_role;
alter table public.sep_keys enable row level security;

create table public.module_configs (
  org_id uuid not null references public.organizations(id) on delete cascade,
  module text not null,
  config jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (org_id, module)
);
grant select, insert, update, delete on public.module_configs to authenticated;
grant all on public.module_configs to service_role;
alter table public.module_configs enable row level security;

create table public.usage_events (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizations(id) on delete cascade,
  operation text not null,
  module text,
  key_id uuid,
  outcome text not null default 'success',
  raw jsonb,
  occurred_at timestamptz not null default now()
);
create index usage_events_org_time on public.usage_events(org_id, occurred_at desc);
grant select, insert on public.usage_events to authenticated;
grant all on public.usage_events to service_role;
alter table public.usage_events enable row level security;

create table public.siem_destinations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  kind text not null,
  endpoint text not null,
  format text not null default 'json',
  enabled boolean not null default true,
  last_status text,
  last_sent_at timestamptz,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.siem_destinations to authenticated;
grant all on public.siem_destinations to service_role;
alter table public.siem_destinations enable row level security;

create table public.audit_log (
  id bigint generated always as identity primary key,
  org_id uuid references public.organizations(id) on delete cascade,
  actor_id uuid,
  actor_email text,
  action text not null,
  details jsonb,
  created_at timestamptz not null default now()
);
grant select, insert on public.audit_log to authenticated;
grant all on public.audit_log to service_role;
alter table public.audit_log enable row level security;

-- Helpers
create or replace function public.org_ancestors(_org uuid)
returns table(id uuid) language sql stable security definer set search_path = public as $$
  with recursive a as (
    select o.id, o.parent_id from organizations o where o.id = _org
    union all
    select o.id, o.parent_id from organizations o join a on o.id = a.parent_id
  ) select a.id from a
$$;

create or replace function public.has_org_role(_user uuid, _org uuid, _roles public.org_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships m
    where m.user_id = _user and m.role = any(_roles)
      and m.org_id in (select id from public.org_ancestors(_org))
  )
$$;

create or replace function public.can_view_org(_user uuid, _org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_org_role(_user, _org, array['admin','operator','viewer','auditor']::public.org_role[])
    or exists (select 1 from organizations where id = _org and is_demo)
$$;

create or replace function public.can_manage_org(_user uuid, _org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_org_role(_user, _org, array['admin','operator']::public.org_role[])
$$;

create or replace function public.is_org_admin(_user uuid, _org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_org_role(_user, _org, array['admin']::public.org_role[])
$$;

-- Policies
create policy "view orgs" on public.organizations for select to authenticated using (public.can_view_org(auth.uid(), id));
create policy "create child orgs" on public.organizations for insert to authenticated with check (parent_id is not null and public.is_org_admin(auth.uid(), parent_id));
create policy "update orgs" on public.organizations for update to authenticated using (public.is_org_admin(auth.uid(), id));
create policy "delete orgs" on public.organizations for delete to authenticated using (parent_id is not null and public.is_org_admin(auth.uid(), parent_id));

create policy "view memberships" on public.memberships for select to authenticated using (user_id = auth.uid() or public.can_view_org(auth.uid(), org_id));
create policy "admin manage memberships" on public.memberships for all to authenticated using (public.is_org_admin(auth.uid(), org_id)) with check (public.is_org_admin(auth.uid(), org_id));

create policy "admin invitations" on public.invitations for all to authenticated using (public.is_org_admin(auth.uid(), org_id)) with check (public.is_org_admin(auth.uid(), org_id));

create policy "view keys" on public.sep_keys for select to authenticated using (public.can_view_org(auth.uid(), org_id));
create policy "manage keys" on public.sep_keys for all to authenticated using (public.can_manage_org(auth.uid(), org_id)) with check (public.can_manage_org(auth.uid(), org_id));

create policy "view conf" on public.module_configs for select to authenticated using (public.can_view_org(auth.uid(), org_id));
create policy "manage conf" on public.module_configs for all to authenticated using (public.can_manage_org(auth.uid(), org_id)) with check (public.can_manage_org(auth.uid(), org_id));

create policy "view usage" on public.usage_events for select to authenticated using (public.can_view_org(auth.uid(), org_id));
create policy "manage usage" on public.usage_events for insert to authenticated with check (public.can_manage_org(auth.uid(), org_id));

create policy "view siem" on public.siem_destinations for select to authenticated using (public.can_view_org(auth.uid(), org_id));
create policy "manage siem" on public.siem_destinations for all to authenticated using (public.can_manage_org(auth.uid(), org_id)) with check (public.can_manage_org(auth.uid(), org_id));

create policy "view audit" on public.audit_log for select to authenticated using (public.has_org_role(auth.uid(), org_id, array['admin','auditor']::public.org_role[]));
create policy "write audit" on public.audit_log for insert to authenticated with check (actor_id = auth.uid() and public.can_view_org(auth.uid(), org_id));

-- New user: accept invitations; very first user becomes platform admin
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare platform_id uuid;
begin
  insert into memberships(user_id, org_id, role, email)
    select new.id, i.org_id, i.role, new.email from invitations i
    where lower(i.email) = lower(new.email) and i.accepted_at is null
    on conflict do nothing;
  update invitations set accepted_at = now() where lower(email) = lower(new.email) and accepted_at is null;

  select id into platform_id from organizations where kind = 'platform' limit 1;
  if platform_id is not null and not exists (select 1 from memberships where org_id = platform_id) then
    insert into memberships(user_id, org_id, role, email) values (new.id, platform_id, 'admin', new.email)
    on conflict do nothing;
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Seed
insert into organizations(id, name, kind, contact_email) values
  ('00000000-0000-0000-0000-000000000001','Stormshield','platform','admin@stormshield.eu');
insert into organizations(id, name, kind, parent_id, contact_email) values
  ('00000000-0000-0000-0000-000000000010','Partenaire Démo','partner','00000000-0000-0000-0000-000000000001','partner@demo.example');
insert into organizations(id, name, kind, parent_id, is_demo, sep_tenant_id, contact_email) values
  ('00000000-0000-0000-0000-000000000100','Tenant de démo','customer','00000000-0000-0000-0000-000000000010', true,'39754815-e8f4-4061-9cd1-d45dea3679cd','demo@demo.example');
insert into organizations(name, kind, parent_id, is_test, expires_at, contact_email) values
  ('Acme — Test POC','customer','00000000-0000-0000-0000-000000000010', true, now() + interval '30 days','it@acme.example');

insert into sep_keys(org_id, module, display_name, algorithm, key_length, status, usages, version_count) values
  ('00000000-0000-0000-0000-000000000100','kas','Clé KAS principale','RSA-OAEP',4096,'active','{encrypt,decrypt}',3),
  ('00000000-0000-0000-0000-000000000100','kas','Clé KAS archives','RSA-OAEP',2048,'disabled','{decrypt}',1),
  ('00000000-0000-0000-0000-000000000100','dke','Microsoft 365 DKE','RSA-OAEP',2048,'active','{decrypt}',2),
  ('00000000-0000-0000-0000-000000000100','crypto','Chiffrement applicatif','AES-GCM',256,'active','{encrypt,decrypt}',1);

insert into module_configs(org_id, module, config) values
  ('00000000-0000-0000-0000-000000000100','kas','{"enable":true,"allowed_origins":["https://app.demo.example"]}'),
  ('00000000-0000-0000-0000-000000000100','dke','{"enable":true,"authorized_tenants":["contoso.onmicrosoft.com"]}'),
  ('00000000-0000-0000-0000-000000000100','logs','{"enable":true,"export_url":"https://console/api/public/logs/ingest","authentication":{"enable":true,"type":"basic","user_id":"logs-collector"}}');

insert into usage_events(org_id, operation, module, outcome, occurred_at)
select '00000000-0000-0000-0000-000000000100',
  (array['encrypt','decrypt','wrap','unwrap','rewrap','privatekeysign','digest'])[1 + floor(random()*7)::int],
  (array['kas','crypto','dke'])[1 + floor(random()*3)::int],
  case when random() < 0.03 then 'failure' else 'success' end,
  now() - (random() * interval '30 days')
from generate_series(1, 2500);

insert into siem_destinations(org_id, name, kind, endpoint, format, last_status, last_sent_at) values
  ('00000000-0000-0000-0000-000000000100','Splunk SOC','splunk_hec','https://splunk.demo.example:8088/services/collector','json','ok', now() - interval '5 minutes');
