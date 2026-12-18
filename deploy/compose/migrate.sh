#!/bin/sh
# Applies drizzle/migrations/*.sql once each, in order, with a registry table.
set -eu
export PGPASSWORD="$POSTGRES_PASSWORD"
PSQL="psql -h db -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -qAt"

echo "migrate: waiting for auth.users (created by the auth service)..."
until [ "$($PSQL -c "select to_regclass('auth.users') is not null")" = "t" ]; do sleep 2; done

$PSQL -c "create table if not exists public.app_schema_migrations (name text primary key, applied_at timestamptz not null default now())"

for f in $(ls /migrations/*.sql | sort); do
  n=$(basename "$f")
  if [ "$($PSQL -c "select 1 from public.app_schema_migrations where name='$n'")" = "1" ]; then
    echo "migrate: $n already applied"; continue
  fi
  echo "migrate: applying $n"
  { echo "begin;"; cat "$f"; echo; echo "insert into public.app_schema_migrations(name) values ('$n');"; echo "commit;"; } | $PSQL -f -
done
echo "migrate: done"
