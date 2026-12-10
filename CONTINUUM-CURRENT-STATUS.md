# Continuum — verified progress update

> Project setup preview, 10 December 2026. Verified Local SQLite initialization and scoped setup links are available in the source CLI. Two fresh stdio processes verified persistence, duplicate retry, incremental retrieval and revocation. The Windows browser run now exits cleanly. The link currently supports same-device Local SQLite. Installed IDE lifecycle automation, live Drive and fresh Personal Supabase acceptance remain open. [Setup and test evidence](docs/STORAGE-CORE-FOLLOWUP-2026-12-10.md#project-setup-and-scoped-mcp-preview).

> Core continuation, 10 December 2026, source branch `feature/v0.4-completion-2026-12-07`. The configured MCP uses the loopback API on port 3101. Starting it restored access to the permitted QA project. One authorized checkpoint persisted at revision 19 and an independent stdio process read it back after revision 18. The checkout's separate project remains outside the credential's scope. No grants were changed.
>
> Browser pairing now preserves the one-use code when the wrong provider is selected. The Drive dashboard can discard pending uploads for its selected project after separate bridge approval and exact confirmation. Local and Drive restores verify the saved data before acknowledging restoration. A native Drive backup can also be migrated into a clean Local destination using the existing restore recovery journal, with fresh credentials and preserved record IDs. The source backup and Drive account are preserved. See [commands, evidence and remaining gaps](docs/STORAGE-CORE-FOLLOWUP-2026-12-10.md).

> Source feature sprint, 7 December 2026: owner Drive review replication, explicit extension runtime pairing, scoped browser backups, failed Local-restore binding recovery and the paired Local/Drive browser workspace are implemented on `feature/v0.4-completion-2026-12-07`. Selected regression: 33 tests passed; independent native stdio MCP handoff: 1 passed; runtime/browser acceptance: 4 passed; extension pairing helper: 1 passed; TypeScript/build passed. Drive browser tests use a cache adapter, not Google. No matching Desktop OAuth JSON was found; actual Google, installed IDE hooks, Firefox, full `/app` parity, Drive restoration and provider migration remain unfinished. No push, hosted SQL, deployment or npm publication. [Exact feature matrix, commits, commands and limitations](docs/STORAGE-V0.4-SPRINT-2026-12-07.md).

> Approved production rollout, 6 December 2026: application commit `e65cf01` is pushed to main and live on Vercel and Render. Production desktop/mobile help/download tests passed 8/8 and additional smoke checks passed 12/12. Local remains a source preview and Drive remains private testing; npm 0.3.0 is unchanged. Authenticated connected MCP state still fails without acknowledgement. [Deployment evidence and exact limits](docs/PRODUCTION-DEPLOYMENT-2026-12-06.md) supersede earlier “production unchanged” statements below.

> Storage continuation, 6 December 2026: Local records, approved browser pairing and clean-runtime logical restoration are implemented. Drive has OS-backed desktop OAuth, immutable-event transport, a transactional outbox, conflict retention and canonical CLI/MCP routing in the source preview. Live Google consent/files, Drive browser/extension integration and full public acceptance remain unfinished. Public npm 0.3.0 and deployments are unchanged. See the [current provider matrix, actual checks and blockers](docs/STORAGE-V0.4-PROGRESS-2026-12-06.md). Older preview statements below are historical where superseded.

> Storage choice preview, 5 December 2026: unreleased opt-in SQLite project synchronization added using the existing five MCP contracts, with no Node engine increase or new dependency. Five local tests (including independent-process writes and account-free CLI initialization), four existing synchronization regression tests and the production build passed. Drive transport/OAuth/token storage, browser bridge, complete per-project selection, import and cross-platform/live-IDE acceptance remain unfinished. No publication, deployment, hosted SQL or push for this work. [Implementation and exact limits](docs/STORAGE-CHOICE-IMPLEMENTATION.md).

> Separate setup videos, 5 December 2026: real live-website Extension (76.72s), MCP/IDE (73.56s) and Connectors (55.56s) recordings are live in Help and matching Tools Setup tabs, with captions and written steps. Final Vercel deployment dpl_5fozGuK5bsam1Wxs5mimojpuQthE is READY from 389c001. All 8 production desktop/mobile Help tests and the authenticated three-tab/mobile-layout workflow passed, with no page errors. Nine media hashes/MIME types and three streaming ranges matched; the routing test and build passed. Corrected scoped picker requirements, outdated client commands and mobile overflow without changing authorization or removing content. Native provider capture/IDE trust and new-user storage provisioning are not claimed. [Evidence and limits](docs/SETUP-VIDEOS-2026-12-05.md).

> Help production update, 4 December 2026: owner-approved website deployment is READY at https://continuum-omega-gold.vercel.app/help from commit 9233434. All 6 desktop/mobile production browser checks passed; video, captions, poster and both extension ZIPs match reviewed asset hashes, and video streaming returned HTTP 206. Source was pushed to release/help-walkthrough-20261204 without a main-branch push, Render deployment or npm changes. [Deployment evidence](docs/HELP-PRODUCTION-2026-12-04.md).

> Help walkthrough verification, 4 December 2026: public Help includes written steps, an 89-second real website recording, captions and current public CLI instructions. Five live setup verification groups passed against a disposable hosted QA workspace, plus 6 local desktop/mobile browser tests, 1 media-routing test and the production build. Sign-in/private prompts and IDE trust were not filmed; full public signup, fresh personal-database provisioning and all automatic/provider flows are not claimed. [Actual results and limits](docs/HELP-WALKTHROUGH-2026-12-04.md).

> npm publication update, 4 December 2026: @manicharan.reddy/continuum@0.3.0 is publicly available and latest points to 0.3.0. The downloaded public tarball exactly matches the reviewed SHA-256; fresh registry installation succeeded (15 packages), and registry-installed CLI/MCP checks passed (24 tools, five synchronization handler fixtures). License and third-party notices finalized. Initial registry processing is resolved. No application push or deployment. [Evidence and remaining product limits](docs/NPM-PUBLICATION-2026-12-04.md).

> Verified two-client round trip, 3 December 2026: actual Codex CLI published revision 3; the open Cursor project session retrieved it and published revision 4; a fresh authenticated Codex process retrieved the exact revision 4 acknowledgement. Incremental readback and hosted persistence passed. Existing client settings were preserved. Both clients share one scoped credential, so independent-account isolation is not established. Automatic hooks/context injection, live offline recovery and public onboarding remain unverified. [Actual results and evidence](docs/CODEX-LIVE-SYNC-2026-12-03.md).

> Hosted rollout update: the explicitly approved guarded upgrade committed successfully on vqpgclsyyivozgmgoueg. Post-migration RLS/ACL/RPC/revision checks passed and the schema cache was reloaded. All five connected MCP sync tools passed with persisted revisions 1 and 2, duplicate prevention and incremental readback. Actual Codex/Cursor explicit exchange subsequently passed; see the newer two-client result above. [Actual results and limits](docs/HOSTED-UPGRADE-RESULTS-2026-12-03.md). Earlier missing-schema/approval-pending statements below are historical.

> Live MCP follow-up: authentication and permitted project listing pass; all five sync tools are now exposed, but live get_project_state failed without persistence acknowledgement. No npm checks were repeated. Exact SQL execution approval is pending; backup waiver remains accepted. See docs/ROLLOUT-OWNER-DECISION-2026-12-03.md.

> npm scope update: unpublished package is now @manicharan.reddy/continuum@0.3.0. Registry authentication confirmed manicharan.reddy. The distribution-only rebuild, clean-prefix install, CLI version/help/shim, stdio MCP initialization (24 tools), fixture readback and final-tarball publication dry run passed. No publication or deployment occurred; UNLICENSED still needs owner approval. [Artifact hash and test limits](docs/NPM-SCOPE-VALIDATION-2026-12-03.md).

> Owner decision superseding the earlier backup gate: the owner accepts proceeding without a recoverable backup; do not treat it as a recurring blocker. Native PostgreSQL concurrency remains unverified without further installation attempts. Revised guarded SQL passed 15 local groups and awaits its own explicit execution approval. [Exact candidate, hash and risks](docs/ROLLOUT-OWNER-DECISION-2026-12-03.md).

> Latest rollout follow-up, 3 December: hosted read-only effective-permission preflight completed; backup/restore and native concurrency remain blocked. Portable PostgreSQL 17.11 was downloaded, but Windows Application Control blocked pg_dump and pgvector is unavailable. ZIP routing is fixed locally (7 assertions, 2 archives checked); npm identity remains ENEEDAUTH. No hosted upgrade, push, publication or deployment. See [actual results and owner actions](docs/RELEASE-ROLLOUT-FOLLOWUP-2026-12-03.md).

## Hosted reconciliation follow-up — 3 December 2026

Owner-approved read-only SQL metadata collection is complete for `vqpgclsyyivozgmgoueg`; this supersedes the earlier SQL-access blocker below. The owner SQL query confirms the migration ledger is absent (42P01). Existing 204 columns, constraints, triggers and RLS match the repository baseline; two sync tables, `projects.sync_revision` and three RPCs are missing. The only existing function-body mismatch is the device heartbeat connection predicate. The revised candidate includes API-role administrative and column REFERENCES privilege corrections; existing normal data access, RPC grants and RLS are preserved in local validation. Live inherited permissions still require the read-only preflight.

A guarded minimal upgrade and rollback-only disposable dry run are prepared. **15 local reconciliation validation groups passed, 0 failed** using an export-aligned PGlite PostgreSQL 18 model. This is not a physical restore or independent concurrent PostgreSQL 17.11 test; those remain release gates. No hosted DDL, npm publication or deployment occurred. Exact SQL, evidence, tests, limits and recovery: [hosted reconciliation report](docs/HOSTED-RECONCILIATION-2026-12-03.md).


## Latest blocker-resolution follow-up — 3 December 2026

### v0.3.0 rollout validation — NOT READY TO RELEASE

See [release validation and exact owner actions](docs/RELEASE-VALIDATION-2026-12-03.md). The existing engine/package were not rebuilt. Current hosted public-role synchronization RPC is missing (PGRST202); zero-row GETs show the session/update tables missing (PGRST205), and OpenAPI lacks `projects.sync_revision`. HEAD-only existence checks were misleading and rejected. The migration ledger is inaccessible through REST (PGRST106), so hosted 001–021 reconciliation, RLS-definition review and clone upgrade tests require owner SQL access. No DDL/deployment was performed.

The existing 28,063-byte/18-file tarball passed allowlist and recognized-secret/developer-path scanning. Disposable-prefix install, CLI help, same-version reinstall and uninstall passed on Windows; private state/global installs were preserved. npm identity check failed ENEEDAUTH; scope ownership and UNLICENSED approval remain unresolved. No npm publication occurred. Prior 201 regression results were reused, not rerun without changes.

Kiro was active, Cursor installed but closed, and the connected MCP authentication check succeeded. The loaded tool list lacks the new synchronization operations. Actual IDE-to-IDE exchange/restart, a new public-account acceptance flow and macOS/Linux checks remain unverified; missing hosted synchronization prerequisites prevent end-to-end completion. Read-only preflight and rollback/forward-recovery instructions are prepared. Review/commit is authorized, but publishing, hosted SQL and production deployment still need explicit owner authorization after compatibility validation.

Local reviewed commits: `5b54359` (synchronization) and `1d8b134` (distribution/setup). No push was performed because main triggers deployment and database compatibility is unresolved. Production extension download URLs currently return HTML, not ZIP files; staged downloads are not live downloads.

### Cross-agent synchronization implementation — 3 December 2026

#### Public distribution release preparation

- Prepared unpublished npm candidate `@manicharan.reddy/continuum@0.3.0`: allowlisted JavaScript runtime, CLI/MCP plus adapter scripts, three pinned direct dependencies and no website/backend/service credentials. Build with `node scripts/build-runtime.mjs`, then pack the staged `artifacts/npm-runtime` directory. Owner approval, npm scope ownership and license confirmation are required before publication.
- Public defaults use the deployed hosted API and website, not loopback. `configure-storage` privately saves a selected personal endpoint/public key, rejects privileged keys and clears the previous login/device; explicit environment endpoint overrides remain visible behavior. Project binding and tokens retain scoped workspace authorization. `setup-ide --approve` gates project changes; supported MCP entries still use explicit `mcp on`. Kiro MCP registration and legacy hooks remain unsupported automatically.
- Tools Setup now includes project-specific commands, client selection, release-candidate warnings, versioned extension downloads, update/removal guidance and unsigned Firefox limitations. ZIPs are staged in `public/downloads`; website changes/downloads are not claimed deployed. Schema download continues to derive from migration files, including 021.
- Installed the local tarball in empty Windows prefixes and executed packaged CLI help/version; packaged MCP construction passed. No repository checkout or private backend was needed for those smoke checks. This is not a real new-account synchronization test. Regression results and release gates are documented in [PUBLIC-RELEASE.md](docs/PUBLIC-RELEASE.md).
- Still pending: explicit npm publication approval, owner license/scope decisions, hosted migration reconciliation/021 rollout, a live new non-developer account onboarding/synchronization test, interactive IDE lifecycle verification, actual macOS/Linux installation, Mozilla signing for permanent Firefox installation, and public website deployment. No npm publication or production migration was performed.

- Added migration 021: append-only project checkpoints and scoped agent sessions, transactional project revisions, connection-bound idempotency, retained/flagged stale updates, independent retrieval/writing checks, source-history checks and member RLS. Recovered migrations 001–020 are preserved. No hosted SQL was applied and no new database/authentication system, model or worker dependency was added.
- Existing API/gateway, full MCP and Kiro MCP now route five operations: `get_project_state`, `get_project_updates`, `start_session`, `publish_progress`, `end_session`. CLI `sync` supports UUID binding, session lifecycle, paginated revision reads, explicit reports, observed read-only Git evidence and credential/destination/project/repository/agent-bound private retry queues. Queue entries clear only after record/revision persistence acknowledgement.
- Projects and Activity show scoped checkpoint history, revision/time, blockers/pending/completed work and conflict flags. Project links open the existing project; the copyable IDE prompt grants no access. Reads use the existing selected personal/central storage client without fallback.
- Opt-in, repeatable/removable instruction adapters cover Codex, Claude Code, Cursor and Kiro. A shared bounded script supports optional Codex/Claude/Cursor hooks and preserves other configuration. Hook schemas and installed versions were inspected; actual IDE lifecycle injection/publication has **not** been verified. Kiro 0.12 gets steering/MCP fallback, not guessed modern hook JSON. Claude executable is absent. Hooks cannot ensure publication of a structured report or recover unsaved reasoning after a crash; agent MCP/CLI publication is required.
- Verified **200 unit/database/protocol tests across 25 files**, **38 extension tests**, **54 existing browser cases plus two new desktop/mobile checkpoint UI cases**. TypeScript/production build pass with existing chunk warnings. Real SDK clients over local in-memory transport exchanged updates through fresh local SQL using two separately scoped credentials; these are not interactive IDE or hosted cross-agent tests. Offline tests cover token/destination isolation, original retry keys and missing acknowledgements. Personal-endpoint routing is checked without central fallback. Adapter tests cover repeatability/removal and preservation of other instructions; optional Codex/Cursor config generation was also exercised against their installed version commands in a disposable fixture, not an interactive IDE session.
- Remaining rollout requirements: reconcile/apply 021 to the chosen database with owner authorization, reload configured MCP servers, opt into and trust IDE hooks, then perform actual IDE-to-IDE lifecycle tests and multi-backend concurrency stress checks. No automatic commit, push or production deployment was performed for this new task. Setup and limits: [PROJECT-SYNC.md](docs/PROJECT-SYNC.md).

- Recovered missing device, workspace-agent, relay and activity RPC migration sources; fresh personal schemas now include migrations 001–020 and verify required RPC/RLS presence. Existing hosted projects require ledger/definition reconciliation before upgrade; no hosted SQL was applied.
- Repaired Devices RPC contracts and cross-connection device-heartbeat authorization. Added safe loopback endpoints for free local model providers, retaining HTTPS for remote services.
- Passed 195 unit/database/protocol tests, 38 extension tests and 54 browser tests. TypeScript, production build and Chrome/Firefox 0.2.5 builds passed. npm audit: zero known vulnerabilities.
- CLI login and actual configured SDK MCP entries authenticated for Kiro, Codex, Cursor and Claude Code. Cursor settings were preserved; Kiro unchanged. Claude Code runtime is not installed; interactive IDE sessions remain unverified.
- Live disposable-account authentication, RLS denial, invitation restrictions, device revocation and cross-agent relay permissions passed against the central backend. QA accounts/workspace cleaned up.
- Three fix commits pushed directly to main through `fee4e62`; Vercel READY and Render live, both health checks HTTP 200. Full evidence and commit hashes: [verification report](docs/QA-2026-12-03.md).
- Still blocked/unverified: personal-project SQL/authentication, actual installed-browser capture/restart, local models/continuous worker, interactive IDE use and owner credential rotation. Local runtime download failed with a connection reset; retries stopped at the user's request to finish quickly. No paid services enabled.

## Earlier core integration pass — 3 December 2026
See [the complete verification report](docs/QA-2026-12-03.md) for evidence and limits.

- Fixed credential isolation in the extension queue/deduplication and false save acknowledgements; rebuilt Chrome/Firefox packages as 0.2.5.
- Patched cross-spawn to 7.1.0. Fresh npm audit: zero known vulnerabilities. Optional Chroma advisories remain unresolved upstream.
- Passed 158 unit/SQL/protocol tests, 38 extension tests and all 54 desktop/mobile browser cases. TypeScript and production/extension builds passed.
- Live permitted backend: correct project association, concurrent duplicate prevention, same-ID append to 240 messages, stale-snapshot protection and fresh MCP client readback passed. Test record: `62c3bfe5-3e11-4b8d-840c-36b6dc9e5e7d`.
- Live private QA relay create/post/read/close passed. Kiro authenticated; Codex lacks its stored token, Claude Code lacks a Continuum entry and Cursor has invalid MCP JSON.
- Personal-project login and deployed migration/RLS ledger remain blocked by missing authenticated access. Checked-in migrations also lack device/relay/activity RPC definitions present in the older live database; full fresh-project compatibility is not verified.
- Deployed API reports extraction and semantic providers unconfigured. No paid infrastructure enabled. Actual installed-browser capture/restart, live owner device revocation, cross-user invitations and hosted LLM/worker completion remain pending.
- Four fix commits published through `76b7a37`; Vercel production READY. Deployment details and remaining work are in the report.

## Previous audit ? 2 December 2026


Updated 2 December 2026 (Asia/Calcutta). Audit and reporting only; no application logic changed in this pass.

## Scope and evidence

Reviewed the current `continuum mani` checkout, Git history, migration files, application routes, extension builder, MCP/CLI source, security notes and QA records. Re-ran the unit/SQL/protocol suite, extension tests and production build. Live database migration history and personal-database authentication were not accessible in this pass. Earlier live results below are explicitly attributed to `docs/QA-2026-11-29.md`; they are not new live verification.

The older report's 252 unit, 25 extension and other split totals cannot be reproduced as a like-for-like comparison from this checkout. Current suites group database and MCP checks together; do not add the old counts to the new ones or infer that a changed count means tests failed.

## Improvements since the supplied report

- Activity response parsing and compact heatmap fixed; all 30/60/90-day views have earlier live evidence.
- Chat Links lists captured conversations, filters them, opens saved messages and copies an IDE prompt containing the stable conversation ID. This is authenticated workspace/MCP access, not an anonymous public transcript endpoint.
- Earlier live ChatGPT capture saved an initial conversation, appended a later exchange to the same record, and returned the new messages through MCP. Duplicate snapshots and older retries were also checked. That establishes a tested flow, not universal provider reliability.
- Extension popup/settings improvements, separate website/API addresses, capture timestamps, troubleshooting controls, receiver reconnection and a dismissible inspector. Hidden streaming controls no longer block a finished response in regression tests.
- Reviewed handoff RPC/table mismatches fixed and previously checked through UI and recipient MCP readback.
- Tools Setup offers separate browser extension, MCP and connector instructions. Onboarding and account/provider configuration have regression coverage.
- Personal storage mode separates central account authentication from the user's Supabase project. Fixture tests check that workspace reads use the personal project and reject missing schema rather than silently falling back to the central account database.
- Personal schema download is lazy: the setup chunk dropped from about 118.58 KB to 8.14 KB. Credential and email-limit guidance is clearer. Images and models remain.
- Fixed account sign-out before personal storage is connected. Kept navigation visible during route loading and corrected scroll/animation ordering and demo accessible names.
- Repaired corrupted website punctuation, skipped absent animation targets, stabilized downloaded model scale, paused hidden/offscreen 3D rendering and released shared GPU resources.
- Security changes include trusted-context extension storage, hosting response headers, revocation of self-hosted sessions after password changes and private Docker networking for Chroma. See `SECURITY.md` for limitations and unresolved dependency findings.

## Verification results

| Check | Result | Limits |
| --- | --- | --- |
| Unit/SQL/protocol | 157 passed, 16 files; re-run in this audit | Includes local PGlite schema/RLS and real SDK stdio/HTTP MCP checks; not hosted Supabase verification |
| Extension | 35 passed, 0 failed, 0 skipped; re-run in this audit | DOM/runtime fixtures, not all live browsers/providers |
| TypeScript/production build | Successful | Existing large-chunk warning remains |
| Browser matrix, earlier today | 54 cases: initial 50 passed, 2 navigation failures and 2 headless crashes; after the navigation fix, all 6 targeted desktop/mobile rechecks passed | Public/member/personal-storage fixture builds; two software-rendered browser crashes passed with one worker; Windows preview teardown needed cleanup |
| Extension packages, earlier today | Chrome and Firefox build succeeded, version 0.2.4 | Firefox live installation/capture not verified |
| Python backend, earlier security pass | 12 passed | Not re-run in this audit; optional self-hosted mode, distinct from hosted Supabase/Node |
| CLI | `node server/cli.ts --help` ran and exposed implemented commands | No fresh credential-backed CLI import/export or Claude Code configuration check |
| Hosted application, earlier today | Vercel production READY for application commit `6ef05ab`; alias HTTP 200 | Does not establish every live feature works |

## Database and migration status

This checkout contains ten migrations, `202610310001_website.sql` through `202610310010_personal_storage.sql`. The personal-schema test installs all ten locally and checks schema version 10, authenticated access and anonymous denial. Migrations 011–017 are not present here. Do not apply an old 008–017 checklist without reconciling its source/branch with this schema.

The deployed Supabase migration ledger was not queried. User-reported installation and successful earlier RPC calls are supporting evidence, not proof of the complete deployed ledger. The central account database and each personal project require separate verification.

## Current functionality and remaining limits

| Area | Assessment |
| --- | --- |
| Authentication, projects, memories, approval | Implemented and locally tested; hosted personal-storage login remains blocked/unverified |
| LLM extraction | Provider adapter, validation/replacement and worker path implemented/tested; live model configuration and output quality not verified here |
| Imports | ChatGPT/Claude/Grok export parsing implemented; earlier live normalized JSON import passed |
| Auto-capture and appending | Implemented, fixture-tested and previously live-tested with ChatGPT; current personal-storage deployment, Claude, long/virtualized histories, restarts and concurrent tabs need acceptance tests |
| Project association/history limits | Implemented permission/project scoping with database coverage; current extension destination must match the intended personal project |
| MCP | stdio and HTTP interfaces, scoped permissions, latest `get_conversation`, retrieval, proposals, handoffs and relay tools implemented; local SDK lifecycle/revocation tests pass; deployed remote MCP and current IDE configuration unverified |
| CLI | Scoped-token login/diagnose, project/search, export/import, coding-session capture, MCP configuration and relay commands present; fresh end-to-end CLI run pending |
| IDE links | Stable ID asks an authorized MCP client for the latest saved version; opening a workspace URL alone does not give an IDE access, and existing IDE context does not update without another read |
| Attachments | Metadata capture supported and opt-out tested; do not equate metadata with complete uploaded file contents |
| Worker jobs | Queue/leases/retries/consent/health implemented and locally tested; earlier local worker import passed; hosted always-on worker not verified |
| Security/RLS/devices | Local isolation, permission changes and revocation checks exist; deployed policy/ledger review, live device lifecycle and credential rotation remain pending |
| Billing/team/account deletion | Implementation and selected local coverage exist; paid/configuration-dependent operations and live destructive/security mutations not acceptance-tested |

## Planned feature names

- **Context Engine:** foundations exist in scoped retrieval, project/recent context and optional self-hosted hybrid retrieval/token budgets. A complete separately specified Context Engine is not established by these names alone.
- **Universal Knowledge Vault:** conversations/memories/projects exist; optional self-hosted file ingestion exists. Universal ingestion across tools and deployment modes is not verified.
- **Project Progress Memory:** project notes, context and handoffs exist; no complete automatic progress-tracking feature was identified.
- **Automatic Project Briefing:** on-demand project context exists; no complete automatic briefing workflow was identified.
- **Living Memory Graph:** UI relationship explorers/project context map exist. They do not prove an automatically maintained semantic knowledge graph.

## Git status

Nine logical commits were published directly to `KMCR41207/Continuum` main, through `99683c0` (final QA evidence). Development checkout HEAD before this audit is `f2dfa72`; hashes differ because the clean publishing worktree preserves published history via cherry-picks. Earlier security/cleanup commits were also pushed. Untracked `DEPLOYMENT-GUIDE.md`, `deploy-checklist.md` and `debug.log` were left unchanged and excluded from those commits.

## Prioritized next tasks

1. Complete and verify personal-project authentication, schema ledger, RLS and table/RPC compatibility without sharing or guessing credentials.
2. Run a live extension → personal database → same-ID append → fresh MCP read acceptance test. Confirm destination project and stale-snapshot protection; then test long history, reload/restart and concurrent tabs.
3. Verify Claude Code/other intended IDE MCP configuration with a permitted token, including denial after revocation. Clearly explain fresh reads versus already-loaded IDE context.
4. Verify worker/provider readiness on the actual deployment. Keep optional unavailable services visibly unconfigured; use only approved free infrastructure.
5. Exercise remaining live device, relay and invitation lifecycles; review cloud policies and rotate previously exposed credentials. Recheck the unresolved optional Chroma advisories before using that backend in an untrusted environment.
6. Define acceptance criteria for the five planned feature names before deciding whether any new implementation is needed.

### Suggested question for the Continuum planning chat

Given this verified update, which original acceptance criteria are still missing? Prioritize the smallest remaining tasks for reliable personal-database capture, stable up-to-date IDE reads and safe setup. Distinguish configuration/verification work from genuinely missing implementation; do not count earlier reported test totals or planned feature names as proof of completion.
# 7 December 2026 — Phase 2 security branch (not deployed)

Branch `security/phase2-2026-12-06` is based on `43221f5`. The approved source work is documented in `docs/security/PRE-RELEASE-SECURITY-AUDIT.md`, including commits, red-to-green evidence and limits. Final local results: 250 unit/database tests, 44 extension tests, 14 workspace browser checks and 12 personal-storage browser checks passed. Windows MCP process launch, TypeScript/production build and Chrome/Firefox source builds passed. Tests used disposable/local fixtures; live provider accounts and production synchronization were not accessed.

Migration 022 repairs sync compatibility detection; migration 023 adds explicit owner-confirmed personal-workspace erasure. Neither was applied hosted. Migration must precede frontend rollout, including for existing schema-20 users. CSP remains report-only in repository configuration. Public site/API, extension downloads and published npm package are unchanged; no push, deployment, publication, history rewrite or real-user data deletion occurred.

Credential rotation/event review, actual Chroma deployment/isolation, disposable hosted SQL, live OAuth/IDE/provider journeys, legacy unknown-age queue review and policy/operator approvals remain unresolved. Security/legal documents are drafts for Phase 3 review. Stop before Phase 3 until owner approval.
