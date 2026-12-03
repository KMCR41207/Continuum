# Owner rollout decision — 3 December 2026

The owner explicitly waived the recoverable database backup requirement for this rollout and accepted the recovery risk. Do not buy Supabase Pro. A verified backup/restore is **not a recurring release blocker** for this decision. No recoverable backup has been created; the CSV metadata exports cannot recover deleted/changed customer data. A failed transaction can roll back before commit, but this does not provide post-commit recovery of later writes.

Native independent-connection PostgreSQL 17.11 concurrency validation remains unverified. The existing portable pg_dump was blocked by Windows Application Control, pgvector/build tools are absent, and no Docker/psql environment is currently available on PATH. No installation retry or security-policy bypass occurred in this follow-up. Per the owner's instruction, report this limitation without repeatedly attempting installation. PGlite queued-execution tests must not be described as native concurrent sessions.

## Exact candidate presented for hosted execution approval

Target: `vqpgclsyyivozgmgoueg`.

File: `supabase/upgrades/v0.3.0-vqpgclsyyivozgmgoueg-CANDIDATE.sql`.

SHA-256 of the currently generated UTF-8/LF file:
`9e28985d676a0677b8f70b715c1133c5e55c8ac799c2f474d9f8c7fe8d4a39d4`.

This supersedes earlier candidate hashes because pre-commit verification was added. Git can convert working-tree line endings; verify the exact approved bytes before execution, or obtain approval again if the actual file differs beyond verified line-ending normalization.

Scope: add `agent_sessions`, `project_updates`, `projects.sync_revision`, synchronization/compatibility/list-links RPCs; correct the existing heartbeat connection predicate; remove unnecessary API-role administrative and column REFERENCES privileges and repair observed postgres/public defaults. Preserve normal data permissions, existing RPC ACLs and RLS policies.

The transaction contains dependency and baseline guards, effective-privilege assertions, and pre-commit checks for required RPCs, revision column, RLS/read policies, direct-table permissions, RPC EXECUTE permissions and initial revision/history state. Any exception prevents COMMIT. These checks do not replace live authenticated API or cross-agent testing.

Recheck against completed hosted preflight: all **five dependency hashes match**, all expected new objects are absent, revision column is absent, and the ten elevated table/role pairs match. This reused the completed hosted read-only evidence; no second broad audit or hosted mutation was performed.

Actual validation after adding pre-commit checks: **15 local scenario groups passed, 0 failed**, on the same export-aligned PGlite PostgreSQL 18 model. The candidate and rollback-only dry-run files were regenerated and locally exercised. Native independent PostgreSQL 17.11 locking/restore is not claimed.

Hosted execution remains pending **explicit approval for this exact candidate**, as requested by the owner. The backup waiver alone does not approve migration, deployment or npm publication. After migration approval, run the complete transaction once, stop on errors, run read-only post-migration checks, then verify scoped authenticated persistence and the real IDE exchange. Do not mark synchronization complete based on structural checks or health endpoints.

Other release gates remain: actual IDE lifecycle/public-account acceptance, npm authentication/scope/license/credential rotation, separate deployment approval and separate npm publication approval. Existing completed local commits remain unpushed because main triggers deployment.
