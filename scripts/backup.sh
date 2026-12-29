#!/usr/bin/env bash
# Makes one encrypted copy of the database: out/shiftsync-<date>.tar.gpg
# Needs: DATABASE_URL (Supabase "session pooler" address, port 5432), BACKUP_PASSPHRASE,
# pg_dump of the same version as the database or newer, and gpg.
# How to restore: docs/BACKUPS.md
set -euo pipefail
: "${DATABASE_URL:?missing}" "${BACKUP_PASSPHRASE:?missing}"
if [ "${#BACKUP_PASSPHRASE}" -lt 20 ]; then echo "BACKUP_PASSPHRASE must have at least 20 characters" >&2; exit 1; fi

out="${1:-out}"; tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
mkdir -p "$out"

# 1. Everything of ours: tables, rules, functions and data.
pg_dump "$DATABASE_URL" --schema=public --no-owner --format=custom --file="$tmp/public.dump"
# 2. The accounts, so people can still sign in after a restore.
pg_dump "$DATABASE_URL" --data-only --table=auth.users --table=auth.identities --format=custom --file="$tmp/accounts.dump"

# A copy nobody can read back is worthless, so check what's inside before keeping it.
pg_restore --list "$tmp/public.dump" > "$tmp/public.list"
pg_restore --list "$tmp/accounts.dump" > "$tmp/accounts.list"
for table in organizations organization_members profiles schedules shifts; do
  grep -q "TABLE DATA public $table " "$tmp/public.list" || { echo "Table $table is missing from the copy" >&2; exit 1; }
done
grep -q "TABLE DATA auth users " "$tmp/accounts.list" || { echo "Accounts are missing from the copy" >&2; exit 1; }

file="$out/shiftsync-$(date -u +%F).tar.gpg"
crypt() { gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 "$@" 3<<<"$BACKUP_PASSPHRASE"; }
tar -C "$tmp" -cf "$tmp/all.tar" public.dump accounts.dump
crypt --symmetric --cipher-algo AES256 --output "$file" "$tmp/all.tar"
crypt --decrypt --output "$tmp/check.tar" "$file"
cmp "$tmp/all.tar" "$tmp/check.tar"
echo "Saved $(basename "$file") ($(du -h "$file" | cut -f1))"
