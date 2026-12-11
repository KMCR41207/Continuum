# Continuum current status

Updated 11 December 2026. Source branch `feature/v0.4-completion-2026-12-07`.

## Release status

- The latest recorded production rollout was 6 December from commit `e65cf01`. Production desktop/mobile checks and extension download checks passed in that rollout. The December 10 changes listed below are local. [Deployment verification](docs/PRODUCTION-DEPLOYMENT-2026-12-06.md)
- The published npm release is `@manicharan.reddy/continuum@0.3.0`. Registry installation, CLI and stdio MCP were verified on 4 December. Publishing the updated CLI remains a separate release step. [npm verification](docs/NPM-PUBLICATION-2026-12-04.md)
- The authorized hosted v0.3.0 synchronization upgrade passed post-migration schema checks and all five MCP sync operations. Codex and Cursor explicitly exchanged checkpoints through revision 4. They used a shared scoped credential, so the run did not verify independent-account isolation or automatic IDE hooks. [Hosted upgrade](docs/HOSTED-UPGRADE-RESULTS-2026-12-03.md) [Codex and Cursor verification](docs/CODEX-LIVE-SYNC-2026-12-03.md)
- Security Phase 2 remains on its separate branch. Migration 022 checks project synchronization compatibility. Migration 023 adds confirmed personal-workspace erasure. The phase report records both as unapplied to hosted storage. [Security audit and rollout limits](docs/security/PRE-RELEASE-SECURITY-AUDIT.md)

## Storage and synchronization

| Storage | Current evidence | Remaining acceptance |
| --- | --- | --- |
| Local SQLite | A fresh setup verified a write through a separate SQLite connection. Two stdio processes tested conversation retrieval, progress publication, duplicate retry, incremental readback, read-only permissions and revocation. The browser uses a paired runtime. | Installed IDE lifecycle hooks and broader device acceptance. |
| Personal Supabase | Disposable PostgreSQL tests covered schema compatibility, scoped reads and writes. A permitted hosted QA project returned revision 19 through the configured MCP connection, including incremental readback after revision 18. The separate checkout project was denied by that credential. | Fresh public-account setup and live capture-to-MCP acceptance. |
| Google Drive | On December 11, Desktop OAuth with `drive.appdata` connected and saved the grant in Windows Credential Manager. A disposable checkpoint was uploaded, read back, and retrieved at revision 1 in a separate process with a fresh cache and independent local project credential on the same device. A duplicate checkpoint request stayed at revision 1. Both test events were deleted. | Physical second-device and second-Google-account testing. |
| Self-hosted server | The separate FastAPI distribution has local authentication, scoped access, SQLite, search, jobs and Python stdio MCP. Previous browser and API tests covered the local workspace workflow. | Hosted operations and deployment-level acceptance. See the [self-hosted service guide](services/memory-api/README.md). |

## Current source changes

- **Remote MCP:** The project setup link offers ChatGPT OAuth when the staging instance is enabled and the connected Personal Supabase origin matches. The endpoint provides OAuth discovery, validates the issuer, client, project audience, subject and scopes, and maps the subject to an independently revocable project credential. Read-only authorization blocks progress publication. Hosted staging and live ChatGPT sign-in remain unverified. [Remote staging setup](docs/PROJECT-SYNC.md#isolated-chatgpt-oauth-staging)
- **Current acceptance evidence:** The two affected MCP suites passed 19 tests, including delegated OAuth with simulated issuer responses and an independent-client checkpoint exchange against disposable PostgreSQL fixtures. The certificate-verified loopback HTTPS smoke test and website build passed. The rebuilt runtime review archive is under `artifacts/mcp-oauth-review/`. These checks do not verify live provider or IDE behavior.
- **Drive setup on Windows:** The owner supplied a new Desktop OAuth JSON. The restricted shell blocked the Windows credential helper. The approved shell ran the helper and connected a separate QA profile without changing execution policy. The CLI now checks the Windows credential store before opening Google consent and gives a clear error if the helper is blocked. TypeScript and the fail-fast path passed.
- **Live acceptance blockers:** The configured local Supabase URLs point to the established hosted project. No separate disposable staging database was selected. Kiro was open, but independent IDE lifecycle sync and new browser capture through restart have not been verified.
- **Second Drive account:** The first attempt timed out before Google's callback. A fresh authorization succeeded, but both QA profiles resolved to the same Google account. The isolation probe stopped before creating any Drive test files. A different Google test account is still needed.
- **Connections:** **Project setup link** opens the selected project's context and recent checkpoints. IDE access requires an approved scoped credential. Read access covers permitted conversations and reviewed memories. Writing permits progress checkpoints and proposed memory changes. ChatGPT and Claude have separately named capture setups. The extension uses one capture credential per browser profile.
- **Personal Supabase IDE setup:** Tools Setup links directly to the selected project's credential approval. The v0.4 terminal credential reuses the saved Personal Supabase settings. Hosted IDE entries on the same OS account currently share the saved CLI login and project binding, so same-device independent IDE credentials are not yet established. TypeScript and the targeted desktop Chromium setup regression passed.
- **Capture:** The cloud-only **Import chat from phone** flow saves explicitly pasted conversation excerpts to the selected project. Drive requires a paired runtime with capture permission. Native phone app capture, status-bar capture, and physical-device acceptance remain open.
- **CLI:** The updated source prompt masks input and shows the character count. It retries empty or malformed input. On Windows, `login --clipboard` asks the user to copy the credential after the command starts. The website can supply saved Personal Supabase settings through the approved terminal credential flow.
- **Website:** The long-chat viewer pages through messages with fixed navigation. **Install app** is available in the public navigation, and **Install or update app** is in the workspace sidebar. The browser installs the web app. **Reload to update** reloads the latest published version.
- **Provider recovery:** Browser pairing preserves the one-use code after a provider mismatch. Project-scoped Drive queue clearing requires separate approval. Native Drive backups can restore into a clean Local destination with source data and record IDs preserved. See [operations](docs/OPERATIONS.md) for operational guidance.

## Latest verification

- Storage and synchronization phase: 21 targeted sync tests and two Chromium setup tests passed. Drive used a simulated transport. Mobile used an emulated viewport.
- CLI: Four targeted regression tests and TypeScript passed. A Windows terminal run confirmed masked feedback using fixture input.
- Website install: The production build, two Chromium tests and two routing/policy tests passed. Native OS installation on physical phones remains unverified.

## Open work

1. Verify Google Drive synchronization on a second physical device and isolation in a second Google account. Live authorization and same-device fresh-process readback have passed.
2. Run live ChatGPT and Claude capture, append and same-ID MCP readback across the intended storage providers and browsers.
3. Verify automatic IDE lifecycle hooks independently of explicit MCP calls.
4. Review the local changes before any deployment or npm publication.

## Core acceptance follow-up

- Explicit Supabase credential renewal verifies the same project and destination before switching the binding. Login with a changed API or token registers the correct device. Drive refresh preserves a rotated Google refresh token. CLI progress distinguishes a queued Drive upload from confirmed cloud persistence.
- A confirmed, conflict-free write advances the next publication base without skipping unread incremental checkpoints. The CLI setup link opens the project in Connections and the page offers client-specific setup.
- 21 targeted unit/integration tests passed in this pass, including independent MCP credentials exchanging all five sync operations over loopback Streamable HTTP backed by disposable PostgreSQL. Two Chromium project-setup fixtures and the production build passed.
- The separate Google Drive QA profile now has verified authorization and same-device cloud readback. Fresh hosted Personal Supabase acceptance requires a disposable project. The installed Codex and Claude Code CLIs reported signed out, and Cursor and Kiro launchers were found. A new real IDE lifecycle cycle and live ChatGPT/Claude capture remain unverified.

## v0.4.0 release review

- Built and packed `@manicharan.reddy/continuum@0.4.0` under `artifacts/`. The first review tarball had 39 entries and SHA-256 `1061fbc2fb076a87ec1a787b9f95a8a0519170a0da98654bf966b4a651c24da8`. A clean npm prefix installed 15 packages, and the installed Windows shim reported version 0.4.0. The initial default-cache/registry attempts failed with permission errors. The workspace cache and authorized registry access resolved them.
- Installed runtime acceptance passed against disposable real SQLite. Two separate local MCP credentials exercised checkpoint publication, exact revision 1 readback after the writer restarted, duplicate retry, read-only denial, wrong-project denial and revocation.
- Installed Claude Code 2.1.341 in an isolated workspace prefix. Its actual `mcp list` connected to the packaged stdio runtime after explicit local registration. Repository-provided project-scope registration correctly reported pending approval. The installed Claude Code and Codex CLIs reported signed out, so model-driven lifecycle hooks were not exercised.
- The configured hosted QA connection read revision 19 and retrieved both previously supplied saved conversations by ID. The separate checkout project remains outside the credential's scope. No new live provider capture, append or hosted write was performed.
- Fresh Personal Supabase onboarding, provider capture and appending, second-device Drive replication, and authenticated IDE lifecycle acceptance remain open. No deployment or publication occurred.

## Remote project acceptance follow-up

- The setup link now shows an explicitly configured HTTPS endpoint for Claude web. The opt-in HTTP route accepts a bearer credential scoped to exactly one project with retrieval enabled. It restricts the exposed tools and forwards project-scoped operations to the configured Supabase instance. Details are in [project synchronization](docs/PROJECT-SYNC.md#remote-project-connections).
- Three MCP integration tests passed, including the new loopback project route using disposable PostgreSQL. Missing, global, wrong-project and revoked credentials were denied. A scoped connector credential published revision 1 and read it back. Desktop and mobile Chromium setup checks and the production build passed.
- The shipped MCP module changed, so the review tarball was refreshed. SHA-256 `42706bf61b0847ad47ddc6d98cce6aaad6c7f29a985bb0c11f74b002dffb1401`. Clean offline installation succeeded, and the packaged stdio server exposed the existing capture tool and all five synchronization operations.
- Real Claude acceptance needs an approved staging HTTPS endpoint for a disposable Supabase project and a Claude account/workspace with custom request headers. ChatGPT's private connector requires OAuth or another supported authenticated path. No live connector, deployment or registry publication occurred.
