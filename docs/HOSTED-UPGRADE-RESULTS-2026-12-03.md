# Hosted v0.3.0 upgrade results — 3 December 2026

> Real Codex update: login is confirmed outside the restricted sandbox. After restoring its configured loopback API and using normal automatic-review mode, an actual Codex CLI session retrieved revision 2, published revision 3 and verified persisted readback. Cursor control approval timed out; the two-IDE round trip and automatic hooks remain unverified. [Actual evidence and pending step](CODEX-LIVE-SYNC-2026-12-03.md).

Target: `vqpgclsyyivozgmgoueg`. **Approved upgrade committed successfully.** This supersedes earlier reports that the hosted synchronization objects were absent or execution approval was pending. The owner explicitly authorized this exact candidate and retained the backup waiver. No recoverable backup was created.

## Transaction and verification

Executed `supabase/upgrades/v0.3.0-vqpgclsyyivozgmgoueg-CANDIDATE.sql` through the signed-in Supabase SQL Editor. The target project URL was verified and the exact UTF-8/LF file hash matched `9e28985d676a0677b8f70b715c1133c5e55c8ac799c2f474d9f8c7fe8d4a39d4` before staging. Dependency/baseline guards and pre-commit verification ran inside the transaction. The editor returned **Success. No rows returned**; no validation exception occurred. Do not reapply the candidate: its baseline guards intentionally reject an upgraded database.

Post-migration verification and `NOTIFY pgrst, 'reload schema'` then executed successfully. Ten verification result sets were combined into a single JSON result. Local evidence: ignored `artifacts/hosted-post-migration-2026-12-03.json`.

Verified results:

- `agent_sessions`, `project_updates`, `agent_project_request(text,text,jsonb)`, `personal_storage_status()` and `list_links(uuid)` exist.
- `projects.sync_revision` is bigint, NOT NULL, default 0.
- Both new tables have RLS enabled and authenticated member SELECT policies (`session_read`, `progress_read`).
- Residual elevated anon/authenticated public-table or column privileges: **zero rows**. The approved administrative privilege corrections are effective.
- Synchronization and heartbeat RPCs retain SECURITY DEFINER with empty search_path; the compatibility probe is not SECURITY DEFINER. RPC ACLs match the reviewed intended roles.
- Both API roles can execute the synchronization RPC, whose scoped credential checks still apply inside the function.
- Duplicate project revisions: **0**; duplicate retry keys: **0**; project/history revision mismatches: **0**, at the initial post-migration verification.

## Live MCP persistence tests

All five synchronization MCP tools were exercised against the permitted Continuum project `aa5f952c-7656-4818-9dd5-e0835ec779f7` after the cache reload. This was the currently connected MCP credential, labelled provider `claude`; it is not evidence of two independent Codex/Cursor IDE sessions.

1. `get_project_state`: succeeded, initial revision 0, empty history.
2. `start_session`: persisted session `b27592f7-0ef7-4d67-8af5-a7599cbb9fa4`, status active.
3. `publish_progress`: persisted a factual migration-verification checkpoint at revision **1**, record `03983a7e-6b10-4ab9-bf6b-16e3d1237066`, conflict false.
4. `get_project_updates`: returned revision 1 with the submitted checkpoint.
5. Identical publication retry: `duplicate:true`, same record and revision 1; no additional checkpoint created.
6. `end_session`: persisted revision **2**, completed status, record `36986520-22ef-4a45-80c8-fdbb1a8c6350`.
7. Incremental `get_project_updates` with after_revision 1 returned **only revision 2**, next_revision 2, has_more false.

These are persisted hosted results, not a loopback fixture. Checkpoints describe the actual verification and explicitly retain the unverified IDE steps. They were not deleted: project updates are append-only application history.

## Remaining verification

The installed Codex CLI is 0.171.0-alpha.13.2 and its login-status check reported **Not logged in**. The owner began device-code login; the provided screenshot reports that device-code sign-in must first be enabled in ChatGPT Security Settings. Account authentication/security settings require owner interaction. No passwords, access tokens or device codes are stored in this report.

Cursor 3.9.16 is installed. Its existing Continuum MCP entry points to the source CLI `mcp serve` and supplies an API endpoint; it relies on the user's existing local scoped-token state. The entry was inspected without exposing or overwriting credentials. Computer Use was stopped by the owner with Escape before a real Cursor session was tested.

Actual Codex → Continuum → Cursor → Continuum → fresh Codex exchange, automatic context retrieval, IDE lifecycle hook execution and live offline recovery remain **unverified**. Native independent-connection PostgreSQL 17.11 contention testing also remains unverified; earlier PGlite queued-execution results must not be promoted to that claim. No new code defect was established by the successful post-migration MCP checks.

No npm checks were repeated in this migration pass. No npm publication, application deployment, push or paid infrastructure was used. Separate publication/license and deployment approvals remain required. Next: owner completes Codex login, then verify actual independently running IDE sessions and permitted project isolation before public-user acceptance and release approvals.
