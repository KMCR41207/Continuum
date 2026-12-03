# v0.3.0 rollout follow-up — 3 December 2026

> Hosted rollout update: the explicitly approved guarded upgrade committed successfully on vqpgclsyyivozgmgoueg. Post-migration RLS/ACL/RPC/revision checks passed and the schema cache was reloaded. All five connected MCP sync tools passed with persisted revisions 1 and 2, duplicate prevention and incremental readback. Actual Codex/Cursor IDE exchange remains unverified pending Codex login and live IDE testing. [Actual results and limits](HOSTED-UPGRADE-RESULTS-2026-12-03.md). Earlier missing-schema/approval-pending statements below are historical.

> npm scope update: unpublished package is now @manicharan.reddy/continuum@0.3.0. Registry authentication confirmed manicharan.reddy. The distribution-only rebuild, clean-prefix install, CLI version/help/shim, stdio MCP initialization (24 tools), fixture readback and final-tarball publication dry run passed. No publication or deployment occurred; UNLICENSED still needs owner approval. [Artifact hash and test limits](NPM-SCOPE-VALIDATION-2026-12-03.md).

> Owner decision superseding the earlier backup gate: the owner accepts proceeding without a recoverable backup; do not treat it as a recurring blocker. Native PostgreSQL concurrency remains unverified without further installation attempts. Revised guarded SQL passed 15 local groups and awaits its own explicit execution approval. [Exact candidate, hash and risks](ROLLOUT-OWNER-DECISION-2026-12-03.md).

Decision: **blocked before hosted upgrade; not released**. The owner requested completion and meaningful incremental commits. No push was performed because main triggers deployment and separate deployment approval remains required.

## Completed in this follow-up

The prepared read-only preflight was executed through the signed-in Supabase SQL Editor on `vqpgclsyyivozgmgoueg`. Its nine SELECT result sets were aggregated into one JSON row to avoid the editor's 100-row display cap. No customer rows, passwords or tokens were requested. The CSV is outside Git at `C:\Users\qwert\Downloads\Supabase Snippet Untitled query (2).csv`; SHA-256 `d13a9502c7747e5db73b144d252f089676967a2d8bee9576655de22ddf4c6314`. Parsed metadata remains in ignored `artifacts/hosted-release-preflight.json`.

- Hosted PostgreSQL: **17.11**, execution role postgres.
- Migration ledger absent. Both sync tables, all three missing RPCs and `projects.sync_revision` remain absent.
- All five dependency source hashes match the reviewed candidate.
- Effective-permission checks return 50 table/role rows; 10 rows confirm administrative permissions on the five previously identified tables for both API roles. These include TRUNCATE/TRIGGER/REFERENCES/MAINTAIN. Neither API role has direct memberships in the pg_auth_members export; has_table_privilege already includes effective inheritance/PUBLIC semantics.
- Existing policy and default-ACL metadata were collected. No hosted permissions were changed.

Supabase's actual Backups page reports **Free Plan does not include project backups**. No plan upgrade or paid service was enabled. Schema/metadata CSVs are not a database backup.

The official EDB PostgreSQL 17.11 portable ZIP was downloaded into ignored local artifacts. Initial transfer reset; one resumed transfer completed at 340,719,294 bytes. Local SHA-256: `6eabdf00d2893713b75db4336a23c3fdf505f056e217ec6e2e95d901750cfea3`. This is a local integrity identifier, not an independently matched vendor checksum. Selected runtime directories were extracted with path traversal checks. `postgres --version` reports PostgreSQL 17.11. **Windows Application Control blocked pg_dump.exe**, and no bypass was attempted. pgvector is absent from the archive, and Visual C++ build tools, Docker and installed WSL were not available. No independent server test, backup or restore is claimed. No database connection credential was found in configured local environment files; the dashboard login does not supply the database password.

The existing [backup/restore runbook](RELEASE-BACKUP-AND-RESTORE.md) supplies credential-safe commands and restoration checks. Owner interaction is needed to provide an approved usable PostgreSQL 17.11/pgvector environment and a private libpq source connection. Do not disable application-control policies or paste passwords into chat.

## Download routing correction

The Vercel SPA fallback now excludes `/downloads/` as well as `/assets/`. ZIP responses have application/zip and attachment headers. Seven local route assertions passed: known/missing downloads and assets bypass the SPA rewrite, while existing app/storage routes retain it. Both checked-in archives open successfully and contain exactly one manifest at version 0.2.5 (14 entries each). No new UI or extension rebuild was needed.

This is **local configuration validation**, not a Vercel routing integration test. The corrected configuration has not been deployed. Production ZIP signatures/content types still require verification after authorized deployment; missing archives should return 404 rather than the app shell.

## Package and tests

- npm authentication was checked with npm.cmd: **ENEEDAUTH**. No login, account creation, package staging or publication was attempted.
- The existing 28,063-byte package has unchanged SHA-256 `c46049a3bdf90e7200626e3c4d5fac4025fd4b2cc562c51a1570abb59bd1ac73`. Earlier contents/clean-prefix install checks were not unnecessarily repeated.
- Owner scope ownership, UNLICENSED approval and credential rotation remain unverified.
- The **15 local reconciliation validation groups** are retained from the preceding reconciliation pass; they were not newly rerun in this follow-up. Their PostgreSQL 18 PGlite/queued-execution limitations remain unchanged.
- New executed checks: hosted read-only preflight, seven local routing assertions, two ZIP/manifest checks, npm identity check, archive size/hash and PostgreSQL version probe. Backup/restoration, native concurrent transactions and live IDE exchange were **not executed**.

## Commits and release gates

- `889c846`: hosted schema comparison and read-only metadata collection.
- `0f96f49`: guarded upgrade, least-privilege corrections and disposable validation script.
- `d8d55b5`: release preflight and post-upgrade verification SQL.
- `bd59719`: extension ZIP routing correction.
- `d3aaee8`: credential-safe backup/restore runbook.

Reconciliation/status evidence is committed separately after these completed units. Existing unrelated deployment notes and debug.log are excluded. Dumps, downloaded runtimes and metadata exports remain outside tracked files.

The exact migration candidate remains [v0.3.0-vqpgclsyyivozgmgoueg-CANDIDATE.sql](../supabase/upgrades/v0.3.0-vqpgclsyyivozgmgoueg-CANDIDATE.sql), logical SHA-256 `1fb415bd95bd5c0f4cb2e33b3ea639ba361f6df4cd6e6c2126e8b439ab25d1aa` from the generator (Git may normalize working-tree line endings). Before execution, verify the bytes/hash of the actual reviewed file rather than substituting a previous hash.

Required sequence: obtain usable local tools/private source connection; create and restore a verified backup; run independent PostgreSQL 17.11 concurrency/isolation tests; present the exact candidate and evidence for migration approval; apply once and verify authenticated API operations; run real Codex/Cursor/Kiro and new-account acceptance; obtain deployment approval; deploy/verify persisted synchronization and ZIP downloads; obtain separate npm publication approval after authentication/scope/license/rotation checks; publish and install from the registry.

Existing deployment addresses from the prior deployment record (not newly deployed or synchronization-verified here):

- Frontend: https://continuum-omega-gold.vercel.app
- Backend: https://continuum-api-zr3h.onrender.com

No v0.3.0 npm publication URL can be reported as working. Intended package page after successful publication: https://www.npmjs.com/package/@manicharan.reddy/continuum. Public-user onboarding and real IDE-to-IDE synchronization remain unverified until the database gate is resolved.
