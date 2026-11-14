alter table public.memberships add column if not exists source text not null default 'manual' check (source in ('manual','sso'));

create table public.sso_connections (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  provider text not null check (provider in ('microsoft','okta')),
  email_domain text not null unique check (email_domain = lower(email_domain) and email_domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.sso_connections to authenticated;
grant all on public.sso_connections to service_role;
alter table public.sso_connections enable row level security;

create or replace function public.sso_connection_org_kind_check()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from organizations where id = new.org_id and kind in ('platform','partner')) then
    raise exception 'SSO is only available for platform and partner organizations';
  end if;
  return new;
end $$;
create trigger sso_connection_org_kind before insert or update on public.sso_connections
for each row execute function public.sso_connection_org_kind_check();

create policy "admins view sso" on public.sso_connections for select to authenticated using (public.is_org_admin(auth.uid(), org_id));
create policy "admins manage sso" on public.sso_connections for all to authenticated using (public.is_org_admin(auth.uid(), org_id)) with check (public.is_org_admin(auth.uid(), org_id));

create table public.sso_group_mappings (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.sso_connections(id) on delete cascade,
  group_name text not null check (length(group_name) between 1 and 200),
  target_org_id uuid not null references public.organizations(id) on delete cascade,
  role public.org_role not null,
  created_at timestamptz not null default now(),
  unique (connection_id, group_name, target_org_id)
);
grant select, insert, update, delete on public.sso_group_mappings to authenticated;
grant all on public.sso_group_mappings to service_role;
alter table public.sso_group_mappings enable row level security;

create or replace function public.sso_mapping_target_check()
returns trigger language plpgsql security definer set search_path = public as $$
declare conn_org uuid;
begin
  select org_id into conn_org from sso_connections where id = new.connection_id;
  if conn_org is null or not exists (select 1 from public.org_ancestors(new.target_org_id) a where a.id = conn_org) then
    raise exception 'Target organization must belong to the SSO organization';
  end if;
  return new;
end $$;
create trigger sso_mapping_target before insert or update on public.sso_group_mappings
for each row execute function public.sso_mapping_target_check();

create policy "admins view sso mappings" on public.sso_group_mappings for select to authenticated
  using (exists (select 1 from public.sso_connections c where c.id = connection_id and public.is_org_admin(auth.uid(), c.org_id)));
create policy "admins manage sso mappings" on public.sso_group_mappings for all to authenticated
  using (exists (select 1 from public.sso_connections c where c.id = connection_id and public.is_org_admin(auth.uid(), c.org_id)))
  with check (exists (select 1 from public.sso_connections c where c.id = connection_id and public.is_org_admin(auth.uid(), c.org_id)));