# Hosted database reconciliation — 3 December 2026

> Owner decision superseding the earlier backup gate: the owner accepts proceeding without a recoverable backup; do not treat it as a recurring blocker. Native PostgreSQL concurrency remains unverified without further installation attempts. Revised guarded SQL passed 15 local groups and awaits its own explicit execution approval. [Exact candidate, hash and risks](ROLLOUT-OWNER-DECISION-2026-12-03.md).

> Latest rollout follow-up, 3 December: hosted read-only effective-permission preflight completed; backup/restore and native concurrency remain blocked. Portable PostgreSQL 17.11 was downloaded, but Windows Application Control blocked pg_dump and pgvector is unavailable. ZIP routing is fixed locally (7 assertions, 2 archives checked); npm identity remains ENEEDAUTH. No hosted upgrade, push, publication or deployment. See [actual results and owner actions](RELEASE-ROLLOUT-FOLLOWUP-2026-12-03.md).

Target: `vqpgclsyyivozgmgoueg`. Decision: **candidate prepared and locally tested; hosted application remains blocked**. Only owner-approved read-only metadata SQL was executed on the hosted project. No hosted DDL, publication or deployment occurred.

## Evidence and comparison

The owner's exports contain 86 function definitions, 25 tables/204 columns, 34 policy-export rows (four have no policy), 122 constraints, 59 indexes, 16 triggers and 307 table grants. The SQL Editor migration-history query returned PostgreSQL 42P01: `supabase_migrations.schema_migrations` does not exist. No migration history has been inferred or created.

The additional approved [metadata queries](HOSTED-RECONCILIATION-METADATA.sql) were run read-only and exported as `Supabase Snippet Untitled query (1).csv` in Downloads. They confirm PostgreSQL 17.11, pgvector 0.8.2 in `extensions`, vector(384), postgres-owned public tables, exact column types, 1,338 column privileges, schema/default ACLs and event triggers. The custom `ensure_rls` trigger invokes `rls_auto_enable()` on table creation. Supabase-managed event triggers must be preserved.

| Object group | Finding against repository 001–021 | Action |
| --- | --- | --- |
| Tables | `agent_sessions`, `project_updates` missing | Add only these two tables and their associated constraints/indexes/policies |
| Columns | `projects.sync_revision` missing; all existing 204 column types, nullability and defaults match | Add only revision column |
| Functions | `list_links(uuid)`, `personal_storage_status()`, `agent_project_request(text,text,jsonb)` missing | Add these three functions |
| Existing function bodies | Only `agent_workspace_request` differs after whitespace/quote normalization | Add the missing `connection_id=c.id` predicate to device heartbeat; preserve the exported body otherwise |
| Additional function | Hosted `rls_auto_enable()` | Preserve |
| Existing constraints/triggers | All 122 named constraints and 16 triggers match | Preserve |
| Existing indexes | 59 present; vector operator-class qualification differs textually | Preserve; extension/type metadata accounts for qualification |
| Existing RLS | Enable/force flags and all policy fields match | Preserve |
| Existing function grants | No differences | Preserve |

The comparator normalizes whitespace/double quotes while retaining case; it is not a general SQL semantic-equivalence prover. PostgreSQL 18 catalog NOT NULL constraints differ in representation from the hosted PostgreSQL 17 export; matching column nullability does not justify adding duplicate constraints.

## Permission findings

Existing authenticated project writes use column-level INSERT/UPDATE grants. A table-grants-only clone incorrectly denies these writes; the validation model restores the exported column grants rather than broadening table authorization.

There are 105 additional existing table-grant tuples relative to the repository baseline: TRUNCATE, REFERENCES and TRIGGER for service_role on all 25 tables, and for anon/authenticated on `billing_events`, `onboarding_progress`, `plan_catalog`, `sync_jobs` and `workspace_billing`. **RLS does not constrain TRUNCATE.** This is a separate hardening decision requiring owner review; the revised candidate removes these elevated API-role permissions under the new least-privilege instruction, preserves service_role and normal data privileges, and does not establish a remotely exploitable path. It does not prove a remotely exposed TRUNCATE execution path either.

The hosted postgres/public default table ACL also grants TRUNCATE/REFERENCES/TRIGGER/MAINTAIN to API roles. Migration 021 explicitly revokes inherited privileges from anon/authenticated on the two new history tables; the candidate additionally revokes PUBLIC table privileges. The local test confirms authenticated has no TRUNCATE privilege on the new update table.

## Reviewed candidate

- [Minimal upgrade SQL](../supabase/upgrades/v0.3.0-vqpgclsyyivozgmgoueg-CANDIDATE.sql)
- [Rollback-only disposable dry run](../supabase/upgrades/v0.3.0-vqpgclsyyivozgmgoueg-ROLLBACK-DRY-RUN.sql)

Candidate SHA-256: `1fb415bd95bd5c0f4cb2e33b3ea639ba361f6df4cd6e6c2126e8b439ab25d1aa`.

The transaction combines only the missing 020 compatibility/dashboard functions, the heartbeat predicate correction and missing 021 synchronization objects. It uses short lock/statement timeouts and fails closed if target objects already exist or key dependency function bodies differ. It requires the reviewed postgres role. It is deliberately not a repeatable migration runner. It does not replay migrations 001–019, fabricate a ledger, replace existing RLS policies or drop existing data.

## Actual local results

**15 validation groups passed; 0 failed.** These are scenario groups in a dedicated reconciliation script, not a claim that a full regression suite was rerun:

1. Full candidate dry run rolls back new objects.
2. Committed local upgrade preserves an existing tenant sentinel and workspace count.
3. Existing function bodies (except the intended heartbeat correction) and function ACLs remain unchanged.
4. Exported authenticated column grants allow project creation.
5. Two queued submissions produce unique revisions 3 and 4 with exactly one stale-base conflict.
6. Cross-project access and another connection's device heartbeat are denied; own heartbeat succeeds.
7. Outsider RLS hides updates; inherited authenticated TRUNCATE is absent on the new history table.
8. Two scoped agents exchange progress; duplicate keys remain stable, stale updates are retained, same-project readback succeeds, and anonymous direct table reads fail.
9. Revoked credentials cannot retrieve project state.
10. Reapplying the candidate fails closed.

The disposable model uses PGlite PostgreSQL 18, repository 001–019 as a matched public-schema skeleton, all exported function bodies/ACLs, exported table/column grants, relevant default ACLs and the custom auto-RLS trigger. It is an **export-aligned model, not a physical hosted backup restore**. Supabase-managed extension/watch triggers are not reproduced. PGlite serializes queued queries: test 5 is **not** independent multi-backend contention testing on PostgreSQL 17.11.

Reproduction from the repository root, using existing dependencies:

```powershell
node scripts/reconciliation/compare-hosted-schema.ts
node scripts/reconciliation/validate-hosted-upgrade.ts
```

These read private, gitignored evidence in `artifacts/hosted-schema-evidence.json` (`functions`, `columns`, `policies`, `objects` arrays) and `artifacts/hosted-supplemental-metadata.json` (named metadata arrays). The validation script regenerates both candidate SQL files from reviewed repository migrations and the exported heartbeat definition. Results are written to `artifacts/hosted-comparison.json` and `artifacts/hosted-upgrade-validation.json`. Do not commit customer exports or credentials.

## Remaining gates and recovery

1. Before hosted application, obtain a verified backup/restore and run this exact candidate on a disposable PostgreSQL 17.11 instance representing the hosted schema. Test independent concurrent transactions, revision locking and deadlock/timeout behavior. No suitable independent PostgreSQL backend was available in this session.
2. Review the included least-privilege corrections with the owner. Run the read-only preflight to verify live effective permissions and role memberships; if residual inherited/PUBLIC privileges exist, the upgrade aborts rather than broadening its revocations.
3. Re-export read-only metadata if the target changes. Candidate dependency guards are a safety check, not a replacement for the full comparison.
4. Obtain explicit owner approval for the exact candidate/hash and target. The approval received so far covers **read-only metadata only**. Do not run even the rollback-only DDL on the hosted project without further approval.
5. After approval and compatibility validation, apply the candidate transaction once. If it fails before COMMIT, issue ROLLBACK and investigate; do not bypass guards. Verify persisted scoped synchronization through the intended API after application and refresh the PostgREST schema cache if needed.
6. After COMMIT, prefer a reviewed forward fix. Do not drop the new session/update tables or revision column: they may hold new progress. The original exported function definition is the heartbeat recovery reference, but reverting its authorization fix would reintroduce the defect. Restoring a backup requires a plan for post-backup writes and explicit owner authorization. Application rollback does not roll back the database.

Personal-project authentication, real IDE lifecycle exchanges and production synchronization remain outside this database-only pass. No npm release or application deployment is authorized by this reconciliation work.

## Least-privilege completion — revised candidate

This section supersedes the original decision to leave API-role administrative grants unchanged. The owner now explicitly requested corrections. The same candidate file now includes [API-role hardening](../supabase/upgrades/v0.3.0-API-ROLE-HARDENING.sql) inside its single transaction. Copy the **complete candidate SQL**, not just this component.

The corrections revoke TRUNCATE/TRIGGER/REFERENCES/MAINTAIN on the five affected tables from anon/authenticated, remove their independent column-level REFERENCES grants across public tables, and correct the observed postgres/public default table grants. They preserve service_role, RPC EXECUTE, SELECT/INSERT/UPDATE/DELETE and existing RLS policies. These administrative rights are unnecessary for the reviewed browser/RPC integration; TRIGGER and REFERENCES also require additional SQL/schema access to exploit, so grant presence alone does not prove a remote attack path. Default-ACL drift is observed; who originally granted it cannot be established without historical audit logs.

Fourteen earlier scenario groups plus the latest preservation check yield **15 passed, 0 failed**. Additional checks beyond the initial ten:

- Effective TRUNCATE/TRIGGER/REFERENCES resolve true for both API roles on all five affected tables in the export-aligned clone.
- A disposable table with RLS enabled and no policies can still be truncated using the inherited default; this demonstrates the RLS limitation locally, with no hosted data affected.
- After the upgrade, no public-table/column administrative permissions remain effective for either API role. A newly created disposable table no longer inherits authenticated TRUNCATE.
- Both supplied read-only preflight and post-migration verification SQL files execute successfully locally.
- All existing column-effective SELECT/INSERT/UPDATE and table DELETE rights for anon/authenticated/service_role and existing RLS policy definitions compare unchanged before/after.

[Preflight checks](HOSTED-RECONCILIATION-PREFLIGHT.sql) include effective permissions, role memberships, global/schema default ACLs and dependency hashes. [Post-migration checks](HOSTED-RECONCILIATION-VERIFY.sql) inspect required objects, API effective privileges, RPC ACLs, RLS and aggregate revision/idempotency consistency. Run each SELECT separately to export every result as CSV, retaining errors; do not export tokens or customer content. These new queries have been validated locally, **not run on the hosted project in this follow-up**. Live role inheritance must still be checked; the candidate has a fail-closed effective-permission assertion for this reason.

The rollback-only file includes the hardening as well: local rollback restores the transaction's prior state. A post-commit recovery must preserve newly written synchronization data; do not automatically regrant unsafe API permissions or weaken the heartbeat predicate. Restore only specific justified grants after reviewing the retained preflight ACL exports and obtaining owner authorization. No blanket reverse migration is provided because it would reintroduce known authorization defects.

The candidate's final SHA-256 is `1fb415bd95bd5c0f4cb2e33b3ea639ba361f6df4cd6e6c2126e8b439ab25d1aa`. Native PostgreSQL/psql and Docker were unavailable; no independent PostgreSQL 17.11 contention or physical-restore test is claimed. No hosted changes, publication or website deployment were performed.