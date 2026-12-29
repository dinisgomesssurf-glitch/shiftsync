#!/usr/bin/env bash
# Puts a backup made by backup.sh into a NEW, empty Supabase project.
#   DATABASE_URL=... BACKUP_PASSPHRASE=... scripts/restore.sh shiftsync-2027-01-31.tar.gpg
# Never point this at the live database: it stops if it finds tables there.
# Full steps: docs/BACKUPS.md
set -euo pipefail
: "${DATABASE_URL:?missing}" "${BACKUP_PASSPHRASE:?missing}" "${1:?which backup file?}"

tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
sql() { psql "$DATABASE_URL" --no-psqlrc -v ON_ERROR_STOP=1 -qAt "$@"; }

if [ "$(sql -c "select count(*) from pg_tables where schemaname = 'public'")" != "0" ]; then
  echo "This database already has tables. Restore into a new, empty project." >&2; exit 1
fi

gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt "$1" 3<<<"$BACKUP_PASSPHRASE" | tar -C "$tmp" -x

# New Supabase projects let visitors use everything that gets created. Switch that off first,
# or the restored functions would be open to anyone, whatever the backup says.
sql <<'SQL'
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges revoke execute on functions from public;
SQL

# Accounts first, because everything else points at them.
pg_restore --exit-on-error --dbname "$DATABASE_URL" --data-only "$tmp/accounts.dump"
pg_restore --list "$tmp/public.dump" | grep -v ' SCHEMA - public ' > "$tmp/public.list"
pg_restore --exit-on-error --dbname "$DATABASE_URL" --no-owner --use-list "$tmp/public.list" "$tmp/public.dump"

# Lives on Supabase's own accounts table, so it isn't part of the backup.
sql -c "create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user()"

open="$(sql -c "select string_agg(p.proname, ', ' order by 1) from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')")"
echo "Restored $(sql -c 'select count(*) from auth.users') accounts and $(sql -c 'select count(*) from public.organizations') businesses."
echo "Functions a visitor can call (expected: check_username_available, ping): $open"
