# Cross-agent project synchronization

> Verified two-client round trip, 3 December 2026: actual Codex CLI published revision 3; the open Cursor project session retrieved it and published revision 4; a fresh authenticated Codex process retrieved the exact revision 4 acknowledgement. Incremental readback and hosted persistence passed. Existing client settings were preserved. Both clients share one scoped credential, so independent-account isolation is not established. Automatic hooks/context injection, live offline recovery and public onboarding remain unverified. [Actual results and evidence](CODEX-LIVE-SYNC-2026-12-03.md).

> Hosted rollout update: the explicitly approved guarded upgrade committed successfully on vqpgclsyyivozgmgoueg. Post-migration RLS/ACL/RPC/revision checks passed and the schema cache was reloaded. All five connected MCP sync tools passed with persisted revisions 1 and 2, duplicate prevention and incremental readback. Actual Codex/Cursor explicit exchange subsequently passed; see the newer two-client result above. [Actual results and limits](HOSTED-UPGRADE-RESULTS-2026-12-03.md). Earlier missing-schema/approval-pending statements below are historical.

Rollout status: the guarded hosted upgrade committed and explicit Codex/Cursor synchronization passed. See [release validation](RELEASE-VALIDATION-2026-12-03.md) before enabling integrations. Interactive IDE lifecycle verification is still pending.

## Storage and authorization

Migration **021_project_sync.sql** extends the existing projects table and adds `agent_sessions`, `project_updates` and the scoped-token `agent_project_request` gateway. Apply only after reconciling migrations 001–020 with your project's actual ledger; do not replay a fresh database bundle over existing tables. The separately reviewed guarded hosted upgrade was applied with owner authorization; see the rollout results above.

Project links identify UUIDs, not credentials. Every operation revalidates the existing scoped token, workspace/project grant and independent retrieval/writing permission. Source conversation IDs additionally require authorized history access. Browser reads use the existing selected storage client and member RLS. CLI/MCP use the explicitly configured API or personal Supabase endpoint; an error never falls back to central storage.

Progress history is append-only for application roles. A project row lock allocates revisions transactionally. Reusing a connection/project idempotency UUID with identical input returns the original acknowledgement; different input is rejected. Stale-base updates are retained with `conflict:true` rather than overwriting newer work. This is conservative conflict detection, not semantic decision merging: even unrelated stale updates require review. The compact state includes the latest ten updates, not a synthesized or authoritative task-state document. Paginate `get_project_updates` to inspect older history.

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

Observed installed versions: Codex CLI **0.171.0-alpha.13.2**, Cursor **3.9.16**, Kiro **0.12.184**. Claude Code executable was absent. Kiro 0.12 uses legacy hooks: no unverified modern Kiro hook JSON is generated. Its steering instructions and the same five MCP tools provide the fallback. Claude hook setup requires an installed executable; installation was not added as a dependency.

The shared cross-platform `project-sync-hook.mjs` invokes the existing CLI with a 20-second process bound (five seconds per gateway request and at most one queued checkpoint per hook invocation), a recursion guard and no continuation/block decision. Start hooks register a session and retrieve a briefing; prompt hooks read incremental updates. Stop/end hooks attempt to flush already-authored checkpoints. They cannot manufacture a reliable agent report, guarantee publication after every turn, or recover unsaved reasoning after a hard crash. The managed instructions request explicit structured MCP/CLI publication before stopping; missing final reports remain incomplete. No transcript scraping or unsupported IDE API is used. When a hook supplies the documented session ID, it hashes that identity into a separate CLI agent label and returns that label and the Continuum session UUID in the briefing. Use those values for CLI/MCP publication. Without a session ID, the fallback label is shared per IDE: use distinct explicit `--agent` labels for concurrent sessions. Actual same-IDE concurrent lifecycle behavior remains unverified.

Schema references checked on 3 December 2026: [Codex hooks](https://learn.chatgpt.com/docs/hooks), [Claude hooks](https://code.claude.com/docs/en/hooks), [Cursor hooks](https://cursor.com/docs/hooks), [Kiro triggers](https://kiro.dev/docs/hooks/types/). The Cursor documentation URL currently redirects to successor documentation; installed-version compatibility still requires interactive confirmation. Generating a config or running an SDK client does not verify IDE context injection.

## Recovery and verification limits

Private queues are stored under `~/.continuum/sync/<SHA-256 binding>/state.json`; the binding includes endpoint, credential, project, repository and agent label. A changed token or destination does not replay another queue. Writes use atomic replacement and an exclusive lock; corrupt state is preserved and rejected rather than reset. After a process crash, confirm it has stopped before removing a stale `lock` file. `sync flush` retries the original idempotency UUID, and clears an item only after `persisted:true`, a record ID and a revision arrive. A timed-out acknowledgement can safely be retried. No background retry daemon or extra worker/LLM is required.

Automated tests cover fresh local schema/RLS, two independently scoped agent connections, same-ID retry, changed-body rejection, stale revisions, interruption, paginated reads, revoked credentials, outsider/project denial, a fresh SDK session reading another agent's checkpoint, credential-bound offline recovery, and repeatable/removable instruction setup. Local PGlite serializes queries; this is not a multi-backend PostgreSQL concurrency stress test. Actual IDE lifecycle injection and live personal-storage onboarding remain unverified. The central hosted rollout and explicit two-client exchange passed as documented above. Existing Chroma and credential-rotation limitations are unchanged.
