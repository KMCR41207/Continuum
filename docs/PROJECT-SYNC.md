# Cross-agent project synchronization

> Verified two-client round trip, 3 December 2026: actual Codex CLI published revision 3; the open Cursor project session retrieved it and published revision 4; a fresh authenticated Codex process retrieved the exact revision 4 acknowledgement. Incremental readback and hosted persistence passed. Existing client settings were preserved. Both clients share one scoped credential, so independent-account isolation is not established. Automatic hooks/context injection, live offline recovery and public onboarding remain unverified. [Actual results and evidence](CODEX-LIVE-SYNC-2026-12-03.md).

> Hosted rollout update: the explicitly approved guarded upgrade committed successfully on vqpgclsyyivozgmgoueg. Post-migration RLS/ACL/RPC/revision checks passed and the schema cache was reloaded. All five connected MCP sync tools passed with persisted revisions 1 and 2, duplicate prevention and incremental readback. Actual Codex/Cursor explicit exchange subsequently passed; see the newer two-client result above. [Actual results and limits](HOSTED-UPGRADE-RESULTS-2026-12-03.md). Earlier missing-schema/approval-pending statements below are historical.

Rollout status: the guarded hosted upgrade committed and explicit Codex/Cursor synchronization passed. See [release validation](RELEASE-VALIDATION-2026-12-03.md) before enabling integrations. Interactive IDE lifecycle verification is still pending.

## Storage and authorization

Migration **021_project_sync.sql** extends the existing projects table and adds `agent_sessions`, `project_updates` and the scoped-token `agent_project_request` gateway. Apply only after reconciling migrations 001–020 with your project's actual ledger; do not replay a fresh database bundle over existing tables. The separately reviewed guarded hosted upgrade was applied with owner authorization; see the rollout results above.

Project links identify UUIDs, not credentials. Every operation revalidates the existing scoped token, workspace/project grant and independent retrieval/writing permission. Source conversation IDs additionally require authorized history access. Browser reads use the existing selected storage client and member RLS. CLI/MCP use the explicitly configured API or personal Supabase endpoint; an error never falls back to central storage.

Progress history is append-only for application roles. A project row lock allocates revisions transactionally. Reusing a connection/project idempotency UUID with identical input returns the original acknowledgement; different input is rejected. Stale-base updates are retained with `conflict:true` rather than overwriting newer work. This is conservative conflict detection, not semantic decision merging: even unrelated stale updates require review. The compact state includes the latest ten updates, not a synthesized or authoritative task-state document. Paginate `get_project_updates` to inspect older history.

For a new session or checkpoint, use a generated UUID v4 (for example, Node's `crypto.randomUUID()`). An informal hexadecimal identifier can fail UUID validation. If validation rejects a request before persistence, correct the identifier and submit it again. Once a valid checkpoint request has been sent, retain its idempotency UUID for any retry with the same payload. On 19 December, the signed-in Kiro QA agent encountered malformed UUID validation, corrected its request and persisted revision 4.

## Setup

Use Node 22+ and the existing authenticated CLI/MCP configuration. From the target repository, with the existing CLI on PATH:

```sh
continuum login
continuum sync bind <permitted-project-UUID>
continuum sync start --agent codex
continuum sync pull --agent codex
continuum sync publish report.json --agent codex
continuum sync end report.json --agent codex --status completed
continuum sync flush --agent codex
```

The project setup link opens **Connections**. Choose Codex, Cursor, Claude Code or Kiro and create a separate scoped IDE credential. After replacing a revoked Supabase credential, sign in with the new credential and run `continuum sync bind PROJECT_UUID --refresh-credential`. This verifies the same project and destination before replacing the binding. Offline checkpoints remain isolated by the original credential.

A Drive write can be saved in the local outbox before Google confirms it. Treat `pending_remote: true` as awaiting upload. Use `continuum drive sync --project PROJECT_UUID` to check or retry the project's transfers.

If the CLI is not on PATH, substitute `node /absolute/path/to/Continuum/server/cli.ts` for `continuum`. Binding writes only `project: UUID` in `CONTINUUM.local.md`, preserving other local settings, and returns the permanent project link and a copyable IDE prompt. The parser also supports a shared `CONTINUUM.md` UUID and local overrides. Keep `CONTINUUM.local.md` ignored in each target repository. Credentials remain in the existing private CLI store or environment, never in project instructions or links.

Example `report.json` (tests are explicitly agent-reported, not automatically executed by synchronization):

```json
{
  "summary": "Added request validation; review remains",
  "task": "Validate project input",
  "completed": ["Input schema"],
  "pending": ["Reviewer approval"],
  "decisions": ["Keep existing scoped gateway"],
  "changed_files": ["server/example.ts"],
  "tests": [{"command": "npm test", "result": "not run", "source": "agent_reported"}],
  "blockers": [],
  "next_steps": ["Run the targeted tests"],
  "conversation_ids": []
}
```

The CLI separately attaches observed Git branch, HEAD and porcelain path changes using read-only commands. It neither executes claimed tests nor uploads source files, commits, pushes or merges. Avoid secrets in every report; recognized token/private-key patterns and credential fields are rejected, but pattern matching cannot recognize every possible secret.

## IDE adapters and hooks

Opt in explicitly; setup preserves unrelated instructions and MCP settings:

```sh
node /absolute/path/to/Continuum/scripts/setup-project-sync.mjs --root=.
node /absolute/path/to/Continuum/scripts/setup-project-sync.mjs --root=. --hooks=codex,cursor
node /absolute/path/to/Continuum/scripts/setup-project-sync.mjs --root=. --remove --hooks=codex,cursor
```

The first command installs managed sections in `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/continuum-sync.mdc`, and `.kiro/steering/continuum-sync.md`. Repeat setup replaces only its own section. Remove deletes that section while preserving other content. Optional hook setup merges `.codex/hooks.json`, `.cursor/hooks.json`, or `.claude/settings.json`, preserving unrelated event handlers and retaining the original file as `.continuum-backup`. Review/trust the resulting commands in the IDE; setup does not bypass hook trust review.

On Windows, Codex uses a PowerShell-specific `commandWindows` invocation for the quoted Node executable and hook script. The native Codex `SessionEnd` handler uses its supported three-second timeout with a two-second child-process bound; the normal Stop handler retains the longer flush budget. Re-run setup and review the changed hook definitions in `/hooks` after updating the runtime. On December 19 the corrected signed-in Windows CLI received revision 10 through native hook context, persisted revisions 11 and 12 and completed all four lifecycle events on the disposable SQLite project. [Codex hook configuration](https://learn.chatgpt.com/docs/hooks)

Observed installed versions: Codex CLI **0.171.0-alpha.13.2**, Cursor **3.9.16**, Kiro **0.12.184**. Claude Code executable was absent. Kiro 0.12 uses legacy hooks: no unverified modern Kiro hook JSON is generated. Its steering instructions and the same five MCP tools provide the fallback. Claude hook setup requires an installed executable; installation was not added as a dependency.

The shared cross-platform `project-sync-hook.mjs` invokes the existing CLI with a 20-second process bound (five seconds per gateway request and at most one queued checkpoint per hook invocation), a recursion guard and no continuation/block decision. Start hooks register a session and retrieve a briefing; prompt hooks read incremental updates. Stop/end hooks attempt to flush already-authored checkpoints. They cannot manufacture a reliable agent report, guarantee publication after every turn, or recover unsaved reasoning after a hard crash. The managed instructions request explicit structured MCP/CLI publication before stopping; missing final reports remain incomplete. No transcript scraping or unsupported IDE API is used. When a hook supplies the documented session ID, it hashes that identity into a separate CLI agent label and returns that label and the Continuum session UUID in the briefing. Use those values for CLI/MCP publication. Without a session ID, the fallback label is shared per IDE: use distinct explicit `--agent` labels for concurrent sessions. Actual same-IDE concurrent lifecycle behavior remains unverified.

Schema references checked on 3 December 2026: [Codex hooks](https://learn.chatgpt.com/docs/hooks), [Claude hooks](https://code.claude.com/docs/en/hooks), [Cursor hooks](https://cursor.com/docs/hooks), [Kiro triggers](https://kiro.dev/docs/hooks/types/). The Cursor documentation URL currently redirects to successor documentation; installed-version compatibility still requires interactive confirmation. Generating a config or running an SDK client does not verify IDE context injection.

## Recovery and verification limits

Private queues are stored under `~/.continuum/sync/<SHA-256 binding>/state.json`; the binding includes endpoint, credential, project, repository and agent label. A changed token or destination does not replay another queue. Writes use atomic replacement and an exclusive lock; corrupt state is preserved and rejected rather than reset. After a process crash, confirm it has stopped before removing a stale `lock` file. `sync flush` retries the original idempotency UUID, and clears an item only after `persisted:true`, a record ID and a revision arrive. A timed-out acknowledgement can safely be retried. No background retry daemon or extra worker/LLM is required.

Automated tests cover fresh local schema/RLS, two independently scoped agent connections, same-ID retry, changed-body rejection, stale revisions, interruption, paginated reads, revoked credentials, outsider/project denial, a fresh SDK session reading another agent's checkpoint, credential-bound offline recovery, and repeatable/removable instruction setup. Local PGlite serializes queries; this is not a multi-backend PostgreSQL concurrency stress test. Actual IDE lifecycle injection and live personal-storage onboarding remain unverified. The central hosted rollout and explicit two-client exchange passed as documented above. Existing Chroma and credential-rotation limitations are unchanged.

## Remote project connections

The durable project setup link opens **Connections** in the signed-in workspace. It carries a project ID only. Each agent needs independent access. A read grant allows retrieval of permitted conversations, reviewed memories, project state and incremental updates. A write grant also allows checkpoints and memory proposals. IDEs can use the existing scoped CLI and MCP setup.

### Personal Supabase to your IDE

1. Sign in to Continuum and connect the Personal Supabase database from **Storage**. Open or create the project that the tools should use.
2. Choose **Connections → Project setup link**, select the project, then select the IDE and choose **Set up IDE access**. Enable **Memory writing** only if the IDE should publish progress or propose memories. Approve the scope and create the credential.
3. With the updated v0.4 source runtime, run `continuum login --ide <codex|cursor|claude|kiro> --project <PROJECT_UUID>` in the project folder. Copy the **terminal credential** from the approved connection and paste it into the hidden prompt. It includes the saved Supabase URL and publishable key. To use the Windows clipboard prompt, add `--clipboard` after copying the credential in Continuum as prompted. The published v0.3 CLI uses the shared login and manual database configuration.
4. Run `continuum sync bind <PROJECT_UUID> --ide <IDE>` and `continuum mcp on --ide <IDE>` using the IDE-specific commands in **Tools setup**. Restart the IDE and run `continuum sync pull --ide <IDE>` to verify retrieval. Review and trust supported hook settings in the IDE. A new credential for an existing binding may require `--refresh-credential` on the bind command.

Share the same setup link with each client. The updated runtime keeps a private credential and one active project binding per IDE on the same OS account. The project link carries the project ID only. Commands without `--ide` continue to use the legacy login.

### Local SQLite and Google Drive to your IDE

From **Tools setup** in the paired workspace, choose the IDE and run its bind command on the runtime computer. Use `--provider local` or `--provider drive` to match the existing project storage. Approve the binding, and add `--write` only for an IDE that should publish:

```sh
continuum sync bind <PROJECT_UUID> --provider local --ide kiro --approve --write
continuum sync pull --ide kiro
```

Run `continuum mcp on --ide <IDE>` to register the scoped MCP server. In Kiro, open **MCP Servers** and select **Enable MCP** if prompted. Confirm the `continuum-project` server appears, then use explicit sync commands. `continuum mcp off --ide kiro` removes this registration and preserves pre-existing servers. [Kiro MCP configuration](https://kiro.dev/docs/mcp/configuration/)

Codex, Cursor and Claude Code can use the optional profile-specific hook setup. The IDE uses the existing runtime's storage. A mismatched provider is rejected. No hosted login is needed for SQLite. For Drive on another device, authorize the same Google account, run `continuum drive join --project <PROJECT_UUID> --approve` after the first cloud checkpoint is confirmed, then approve that device's IDE binding.

When testing with a specific Google account, pass `--account-email <EMAIL>` to `continuum drive connect`. Continuum checks the account returned by Google before saving the profile.

Run `continuum logout --ide kiro` to revoke that IDE's selected Local or Drive project credential. Other IDEs retain access. Saved data and writes already queued in the shared Drive cache remain. Run the bind command again to issue a fresh credential for that IDE.

Run the HTTP MCP service behind HTTPS on an approved staging origin. Set `MCP_ENABLE_PROJECT_LINKS=true` and allow that hostname in `MCP_ALLOWED_HOSTS`. Configure `CONTINUUM_SUPABASE_URL` and `CONTINUUM_SUPABASE_KEY` for the staging workspace's Supabase project and its publishable key. Each service instance uses one configured Supabase database. The website displays the endpoint only when its `VITE_REMOTE_MCP_DATABASE_ORIGIN` matches the user's connected Personal Supabase origin. Set `VITE_REMOTE_MCP_ORIGIN` to the public HTTPS origin.

In the project's setup link, choose **Claude web** and create a dedicated credential for the selected project. Use the displayed HTTPS endpoint in Claude's custom connector. In its Request headers settings, set `Authorization` to `Bearer <scoped credential>`. Grant writing only if the connector should publish checkpoints or propose memory changes. Rotate or revoke one connector from **Connections** when needed. The endpoint accepts a credential scoped to one project, and the database checks permissions on each request.

Claude custom connector acceptance requires the Request headers feature and access to the staging endpoint. Local SQLite and Drive projects paired to a desktop runtime use their existing local connections. [Claude connector setup](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)

### Isolated ChatGPT OAuth staging

1. Select a separate staging database and QA workspace. Copy `.env.mcp-staging.example` to `.env.mcp-staging`. Store the populated environment, TLS files and grants outside Git. Keep the process bound to loopback when fronted by a TLS reverse proxy.
2. Configure a staging OAuth authorization server with discovery, authorization-code flow, PKCE S256, and an approved predefined client for ChatGPT. Allowlist the exact redirect URI shown in ChatGPT's MCP management page. The issuer must bind the requested `resource` to the token audience. Configure its HTTPS token introspection endpoint and a separate server-side introspection credential. Introspection must return the exact issuer, client ID and project audience, plus the subject, expiration, active status and granted scopes. [OpenAI OAuth requirements](https://developers.openai.com/plugins/build/auth)
3. Issue a scoped Continuum credential independently in **Connections** for each permitted OAuth subject and project. The private grants file is a JSON array with `project_id`, `subject` (the issuer's `sub`) and `credential` per entry. Use one credential per grant, with retrieval permission, exactly the selected project, and writing enabled only on approval. Both OAuth scope and the database credential must allow writes. Revoke the credential in **Connections** to block it immediately. Restart the MCP service after changing the grants file.
4. Start the local staging process with `node --env-file=.env.mcp-staging server/http.ts`. To terminate TLS directly in Node, provide both TLS file paths. For external acceptance, use the approved public hostname and a certificate ChatGPT can trust. Build the corresponding staging website with `VITE_REMOTE_MCP_OAUTH_ENABLED=true` after configuring the public origin and database match. No OAuth credentials belong in `VITE_*` values.
5. After staging deployment approval, fetch `/.well-known/oauth-protected-resource/mcp/projects/<project-id>` and confirm its resource equals the endpoint shown in **Connections**. In ChatGPT custom MCP setup, select OAuth and use that endpoint with the predefined client. Verify `get_project_state`, permitted conversation readback, a persisted progress acknowledgement and fresh-agent incremental readback. Try again with a read-only account and a revoked credential to verify writes and subsequent reads are denied. Browser capture consent is a separate flow. [ChatGPT connector requirements](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)
