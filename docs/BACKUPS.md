# Backups

The free Supabase plan keeps no backups. `.github/workflows/backup.yml` makes one encrypted copy of the database every night and keeps each copy for 30 days. It does nothing until the setup below is done, and it refuses to run while this repository is public, because anyone signed in to GitHub can download the files a public repository's workflows produce.

A copy holds every table, rule and function in `public`, plus the accounts people sign in with. It does not hold Supabase settings (email sender, email texts, redirect addresses), edge functions (they are in this repository) or their secrets.

## Set it up (once)

1. Make the repository private (GitHub → Settings → General → Change visibility). Check first that Vercel still deploys: its free plan only deploys private repositories when the commit's author owns the Vercel account.
2. In Supabase, open **Connect** and copy the **Session pooler** address (port 5432). The direct address doesn't work from GitHub. Put the database password in it.
3. Make up a passphrase of at least 20 characters and keep it in a password manager. Without it the copies can't be opened by anyone, you included.
4. In GitHub → Settings → Secrets and variables → Actions, add `BACKUP_DATABASE_URL` (step 2) and `BACKUP_PASSPHRASE` (step 3).
5. Open Actions → Backup → **Run workflow**. A green run with a `database-backup` file means it works.

Then do one practice restore. A backup nobody has restored is a guess.

## Restore

Always into a **new, empty** Supabase project, never over the live one. The script stops if it finds tables.

1. Create a project in the same region (London, eu-west-2) and copy its session pooler address.
2. Download the copy from Actions → Backup → the night you want, and unzip it.
3. With Postgres 17 tools and `gpg` installed, run:

   ```
   DATABASE_URL='postgresql://…' BACKUP_PASSPHRASE='…' scripts/restore.sh shiftsync-2027-01-31.tar.gpg
   ```

4. Compare the last two lines it prints: the number of accounts and businesses, and the functions a visitor can call. Only `check_username_available`, `ping` and (once calendar links exist) `calendar_feed` belong there.
5. Set up the email sender, redirect addresses and edge functions again, then point `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` at the new project, change the address in `vercel.json` (`connect-src`), and redeploy.

Use `restore.sh` rather than `pg_restore` on its own. New Supabase projects give visitors access to everything that gets created, so a plain restore would open private functions to anyone. The script switches that off first.

## What was tested

On 26 Dec 2026: a full copy and restore between two local Postgres 16 databases built from this repository. Tables, rules, functions, triggers, permissions and rows came back identical. It has not been run against Supabase itself yet.
