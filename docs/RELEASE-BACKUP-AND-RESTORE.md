# v0.3.0 backup and restoration gate

> Owner decision superseding the earlier backup gate: the owner accepts proceeding without a recoverable backup; do not treat it as a recurring blocker. Native PostgreSQL concurrency remains unverified without further installation attempts. Revised guarded SQL passed 15 local groups and awaits its own explicit execution approval. [Exact candidate, hash and risks](ROLLOUT-OWNER-DECISION-2026-12-03.md).

Target: `vqpgclsyyivozgmgoueg`. **Not executed.** The dashboard reports that its Free plan does not include backups. Do not upgrade the plan. The current machine has no PostgreSQL command-line tools, Docker or installed WSL, and no configured database connection credential was found. Schema CSVs and successful PGlite tests are not a recoverable backup.

## Owner setup

Use free local PostgreSQL **17.11** with pgvector **0.8.2**, or a compatible disposable local Supabase environment. A plain PostgreSQL server may not restore Supabase-managed extensions, roles and event triggers; resolve those dependencies before declaring restoration successful. Do not use the production database as the restore destination.

Get the source connection parameters from the project's **Connect** dialog. Prefer direct connection; use the session pooler if IPv6 is unavailable. Do not use the transaction pooler for this procedure. The Supabase login password and service-role JWT are not database passwords.

Configure private libpq service entries named `continuum_source` and `continuum_restore_qa`. Set `PGSERVICEFILE` to that file and `PGPASSFILE` to a private password file, outside this repository. Source must point to this exact project. Restore must point to a disposable **loopback** instance. Keep passwords out of the service file, shell history and chat; restrict the password file to your OS account. Use the dashboard-provided TLS certificate for certificate-verified source connections. PostgreSQL's service/password files let the commands below avoid embedding credentials.

## Backup commands (PowerShell, after installing the tools)

Run in an owner-only folder outside Git, on an encrypted local volume. Use a new timestamped folder. The following commands read the source database; they do not migrate it.

```powershell
$backupDir = Join-Path $env:LOCALAPPDATA ('ContinuumPrivateBackups\vqpgclsyyivozgmgoueg-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $backupDir -ErrorAction Stop | Out-Null
pg_dump --version
psql --dbname='service=continuum_source' -X -v ON_ERROR_STOP=1 -c "SELECT current_database(),current_user,current_setting('server_version');"
if ($LASTEXITCODE) { throw 'Source connection check failed' }
pg_dumpall --database='service=continuum_source' --roles-only --no-role-passwords --file="$backupDir\roles.sql"
if ($LASTEXITCODE) { throw 'Role backup failed; do not proceed' }
pg_dump --dbname='service=continuum_source' --format=custom --verbose --file="$backupDir\database.dump"
if ($LASTEXITCODE) { throw 'Database backup failed; do not proceed' }
pg_restore --list "$backupDir\database.dump" | Set-Content -Encoding utf8 "$backupDir\archive-toc.txt"
if ($LASTEXITCODE) { throw 'Archive listing failed' }
Get-FileHash "$backupDir\database.dump" -Algorithm SHA256 | Format-List | Out-File "$backupDir\sha256.txt"
```

Keep an additional secure offline copy. A checksum and readable archive listing prove neither restoration nor application correctness. This database dump does not back up Storage file bytes, external provider secrets, hosting settings or npm credentials. Retain those separately through their approved backup processes. Never commit any dump, roles export, password file or connection file.

## Restore commands and required evidence

First verify the `continuum_restore_qa` service points only to the intended empty local PostgreSQL 17.11 database and has the required Supabase extension dependencies available. Review roles.sql against its existing platform roles; do not blindly replay it or change managed role passwords. On an empty compatible instance, restore only the reviewed missing roles before the archive. Preserve owner/ACL semantics: do not hide restore errors with `--no-owner` or `--no-acl` and then claim a faithful restoration.

```powershell
psql --dbname='service=continuum_restore_qa' -X -v ON_ERROR_STOP=1 -c "SELECT inet_server_addr(),current_database(),current_setting('server_version');"
if ($LASTEXITCODE) { throw 'QA connection check failed' }
# Stop here unless the printed address is loopback and version is 17.11.
# Apply the reviewed missing-role subset locally only, if required.
pg_restore --dbname='service=continuum_restore_qa' --exit-on-error --single-transaction --verbose "$backupDir\database.dump"
if ($LASTEXITCODE) { throw 'Restore failed; release remains blocked' }
psql --dbname='service=continuum_restore_qa' -X -v ON_ERROR_STOP=1 -f 'docs/HOSTED-RECONCILIATION-PREFLIGHT.sql'
if ($LASTEXITCODE) { throw 'Restored-schema preflight failed' }
```

Retain private logs, archive hash, exact server/extension versions, table counts and restored definitions/grants/RLS comparisons. Verify representative existing authentication and RPC paths. Apply the rollback-only dry run and then the candidate to **disposable restored copies**, never to the source. Use independent sessions for contention, duplicate-key, stale-base, revoked-credential and tenant-isolation tests; PGlite queued queries are not substitutes. The verification SQL checks structure and aggregate consistency, not all behavior.

## Before any hosted execution

Present backup/restore evidence, independent-session results and the candidate hash for explicit owner approval. Only after approval run the single reviewed candidate on the specified project. Its guards intentionally fail on a changed baseline. Reload PostgREST with `NOTIFY pgrst, 'reload schema';` only as part of the approved migration procedure, then run the read-only post-migration checks and scoped authenticated API operations. These actions remain unexecuted.

Reference: [Supabase backup/restore guidance](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore). This runbook uses libpq service files and pg_dump rather than placing connection passwords in command arguments.
