# v0.3.0 release validation — 3 December 2026

> Hosted rollout update: the explicitly approved guarded upgrade committed successfully on vqpgclsyyivozgmgoueg. Post-migration RLS/ACL/RPC/revision checks passed and the schema cache was reloaded. All five connected MCP sync tools passed with persisted revisions 1 and 2, duplicate prevention and incremental readback. Actual Codex/Cursor IDE exchange remains unverified pending Codex login and live IDE testing. [Actual results and limits](HOSTED-UPGRADE-RESULTS-2026-12-03.md). Earlier missing-schema/approval-pending statements below are historical.

> npm scope update: unpublished package is now @manicharan.reddy/continuum@0.3.0. Registry authentication confirmed manicharan.reddy. The distribution-only rebuild, clean-prefix install, CLI version/help/shim, stdio MCP initialization (24 tools), fixture readback and final-tarball publication dry run passed. No publication or deployment occurred; UNLICENSED still needs owner approval. [Artifact hash and test limits](NPM-SCOPE-VALIDATION-2026-12-03.md).

> Owner decision superseding the earlier backup gate: the owner accepts proceeding without a recoverable backup; do not treat it as a recurring blocker. Native PostgreSQL concurrency remains unverified without further installation attempts. Revised guarded SQL passed 15 local groups and awaits its own explicit execution approval. [Exact candidate, hash and risks](ROLLOUT-OWNER-DECISION-2026-12-03.md).

> Latest rollout follow-up, 3 December: hosted read-only effective-permission preflight completed; backup/restore and native concurrency remain blocked. Portable PostgreSQL 17.11 was downloaded, but Windows Application Control blocked pg_dump and pgvector is unavailable. ZIP routing is fixed locally (7 assertions, 2 archives checked); npm identity remains ENEEDAUTH. No hosted upgrade, push, publication or deployment. See [actual results and owner actions](RELEASE-ROLLOUT-FOLLOWUP-2026-12-03.md).

> Database evidence update, 3 December 2026: owner exports and approved read-only supplemental SQL now establish the hosted baseline and absent ledger (42P01). A minimal candidate passes 15 local scenario groups. Independent PostgreSQL 17.11 concurrent validation and explicit hosted-DDL approval remain outstanding. See [the reconciliation report](HOSTED-RECONCILIATION-2026-12-03.md); it supersedes the earlier missing-export/SQL-access statements below. Publication and deployment remain blocked.

Release decision: **NO GO for publication/deployment**. No engine/package rebuild, hosted DDL, npm publication or production deployment was performed in this validation pass.

Reviewed local implementation committed as `5b54359` (synchronization and scoped CLI lifecycle) and `1d8b134` (distribution/setup preparation). Validation/preflight documentation is committed separately. These commits were not pushed: pushing main would trigger production deployment before the database gate is resolved. Existing unrelated untracked deployment notes/debug log were preserved and excluded.

## Database evidence

Read-only probes of the configured central backend found no visible `agent_project_request` under the public role: HTTP 404 / PGRST202. Zero-row GETs for `agent_sessions` and `project_updates` returned HTTP 404 / PGRST205. Hosted OpenAPI shows no `projects.sync_revision`. The initial service-client HEAD probes misleadingly returned no error for absent tables; those results are rejected in favor of GET/OpenAPI evidence. No customer rows were retrieved.

The migration ledger is not exposed through REST (PGRST106). This is not evidence that the ledger is absent. Hosted function bodies, grants and RLS definitions still need owner SQL access. Consequently migrations 001–021 are **not reconciled against hosted definitions**. Personal-project SQL/authentication is also not verified. Do not apply the recovered 011–020 files blindly: older hosted objects may already exist under different migration numbers.

Fresh all-migration installation and RLS are covered by the earlier local tests (201 unit/database/protocol cases overall). Those completed checks were not repeated here. They do not establish safe upgrades of a restored hosted database, which remain blocked by missing owner schema/ledger exports.

## Dry-run, rollout and recovery

1. Owner selects the central/personal target explicitly and runs [RELEASE-PREFLIGHT.sql](RELEASE-PREFLIGHT.sql). Export the ledger, schema-only definitions and grants/policies; do not export customer content or credentials into this repository.
2. Take a verified database backup and restore it into a disposable PostgreSQL/Supabase clone. Compare every 001–021 object and migration number against the recovered definitions; record which objects already exist. Do not invent an upgrade baseline from a version marker.
3. Prepare a missing-changes-only candidate from that comparison. On the disposable clone, execute `BEGIN;` followed by candidate DDL **without its outer BEGIN/COMMIT**, validate RPC signatures/RLS, and `ROLLBACK;`. Do not wrap the original file containing COMMIT in an outer transaction and assume it can still be rolled back. A local rollback-only 021 candidate is staged at `artifacts/021-rollback-dry-run.sql`; it is not an approved hosted upgrade.
4. Test the committed candidate on another disposable restore. Verify fresh and existing-project paths, two independent scoped agents, same-project revision exchange, personal destination isolation, unauthorized/revoked access and restart/offline behavior.
5. Obtain explicit owner authorization for that exact target/candidate, then apply the reviewed transaction. Reload PostgREST's schema cache as appropriate and verify the public-role RPC. Retain preflight and backup evidence.
6. Only then request deployment authorization and publish the reviewed website/API commit. Test a persisted revision through deployed endpoints and a second real IDE; health HTTP 200 alone is insufficient.
7. If DDL fails before commit, roll back. After commit, preserve new checkpoints and prefer a reviewed forward fix. Do not drop progress/session tables as a rollback. Restore the backup only with owner authorization and a plan for post-backup data. Reverting app code does not revert the database.

## Package and commands

Earlier pre-scope-change tarball inspected (superseded; historical evidence only): version 0.3.0, 28,063 bytes, 18 allowlisted files, SHA-256 `c46049a3bdf90e7200626e3c4d5fac4025fd4b2cc562c51a1570abb59bd1ac73`. No unexpected paths, credential filenames, recognized raw scoped tokens, privileged JWTs, private keys or developer paths were found. Pattern scanning is not proof against every secret format. The consumer dependency closure installed successfully without running install scripts; no missing runtime dependency was observed by previous CLI/MCP smoke checks.

This pass verified local-tarball installation into a disposable prefix, CLI help, same-version reinstallation and uninstall. The package directory was absent afterward; no global package or private user state was removed. This does **not** test a future-version upgrade. npm reported zero known vulnerabilities in the reinstall/removal output. Previous clean-prefix version/MCP construction and the 201-test regression remain earlier evidence, not newly repeated results.

`npm whoami` returned ENEEDAUTH. npm scope ownership is unverified. The candidate declares UNLICENSED; the owner must explicitly confirm this choice or provide an approved license before release. No npm publish was attempted. Windows is the only tested OS: WSL is not installed, Docker/psql were not available, and no macOS host was available. Cross-platform design is not cross-platform verification.

## IDE and user acceptance

Native app inventory showed Kiro active and Cursor installed but not running. Kiro's current window was inspected read-only; no user settings were overwritten. The currently connected Continuum MCP `test_connection` succeeded, but the loaded tool list lacks the five new synchronization tools. This establishes existing connection authentication only. Earlier configured SDK probes for Codex/Cursor/Claude remain SDK evidence; no new interactive cross-agent/restart test is claimed.

Because the hosted synchronization RPC/tables are absent, real Codex-to-Cursor persistence, hook injection, concurrent writes and a fresh public-account synchronization flow cannot complete yet. No disposable public account or data was created just to hit this known missing prerequisite. No test data therefore requires deletion in this pass. Claude Code executable was previously absent; Kiro's automatic legacy hooks remain unsupported. Owner should approve/apply the reconciled database candidate, then reload MCP servers, opt into/trust adapters and allow real sessions on a designated QA project. Do not restart an active session before its work is safely checkpointed.

## Owner actions

Production extension download probes returned HTTP 200 with `text/html` and no ZIP signature for both versioned Chrome and Firefox URLs. These are SPA fallback responses, not working downloads. Local ZIPs remain staged; their deployment must be verified by content signature after authorized rollout. Public Tools Setup/schema behavior for v0.3.0 is not considered deployed/accepted. The repository retains current-migration schema generation and explicit temporary-only unsigned Firefox guidance.

- Supply owner-run preflight/ledger/schema results for the chosen database and authorize only a reviewed migration candidate after clone validation.
- Sign into npm locally, confirm ownership of `@manicharan.reddy`, choose/confirm the license and explicitly approve publication of the inspected final artifact. Keep npm credentials out of chat/repository.
- After database compatibility is established, explicitly approve deployment of the reviewed release commit and run a disposable non-developer account through the real public flow.
- Provide macOS/Linux environments for those platform gates. Install Claude Code if that client is required; obtain Mozilla signing for permanent Firefox distribution.
