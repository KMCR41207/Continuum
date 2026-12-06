# Storage choice implementation — 5 December 2026

Status: partial implementation, unreleased. This document does not declare the requested Local + Drive release complete.

**Historical 5 December baseline.** The [6 December provider matrix and validation report](STORAGE-V0.4-PROGRESS-2026-12-06.md) supersedes implementation and test statements below. v0.4.0 remains incomplete and unreleased.

## Implemented

The existing gateway now supports explicit `local` storage alongside the unchanged Supabase path. The five synchronization MCP tool names are unchanged. Unsupported providers fail instead of falling back. Local storage uses Node's built-in SQLite at the existing minimum Node 22.16.0; no dependency or engine increase was made. SQLite remains experimental on that minimum version.

The local database uses schema version 1, foreign keys, WAL, prepared statements, three-second busy timeout and short transactions. Credentials are random per-project tokens, hashed inside SQLite. Sessions and update idempotency are scoped by credential and project. Stale publications retain their payload and receive a conflict flag. Unsupported memory/conversation operations fail; this preview implements project synchronization, not the complete hosted memory product.

Source CLI commands:

```text
continuum configure-storage --provider local --approve --name "My project"
continuum sync bind <returned-project-UUID>
continuum sync start --agent codex
continuum sync publish report.json --agent codex
continuum sync pull --agent cursor
continuum storage export --project <UUID>
continuum storage delete --project <UUID> --approve
```

Run an export with shell output redirection to save its JSON; protect that file because it contains project data. Deletion removes project rows, sessions, events and credentials logically; it does not promise forensic erasure from the disk or previous backups.

These commands require the unreleased source runtime. Published npm 0.3.0 remains unchanged and does not contain this provider.

The trusted runtime chooses the database location below the user's home:

| OS | Relative directory |
| --- | --- |
| Windows | `AppData/Local/Continuum/storage.sqlite` |
| macOS | `Library/Application Support/Continuum/storage.sqlite` |
| Linux | `.local/share/Continuum/storage.sqlite` |

Do not put these directories on a network filesystem or synchronize the live database/WAL/SHM with Drive. Unix file permissions are requested; Windows protection also depends on the user's directory ACLs. Local project reads/writes need no hosted identity. The hosted website and extension have no local SQLite bridge yet.

Selection changes require `--approve`; data is never copied between providers. Existing Supabase configuration without a provider field keeps its old behavior. Explicit API/Supabase environment settings retain precedence over saved settings. This is a runtime destination selection, not yet the requested complete per-project provider-binding system. Export is implemented; import/provider migration is not implemented and must not be described as available.

The first-run source page shows three expandable choices with real availability labels. Supabase setup remains usable; Local is a CLI preview; Drive is unavailable. No website release was performed.

## Actual validation

- `npm test -- tests/unit/local-storage.test.ts`: 5 passed, Windows / Node 24.16.0. Tests cover all five operations, independent-process competing writes (two separate Node connections), monotonic revisions, retained conflict, duplicate retry, export/delete, revocation, scope denial, invalid-write rollback, WAL/foreign-key/timeout settings, second connection readback and CLI initialization/binding with no hosted credentials.
- `npm test -- tests/unit/project-sync.test.ts tests/unit/project-sync-queue.test.ts tests/unit/project-sync-mcp.test.ts`: 4 passed. Existing Supabase SQL harness, queue and MCP regression fixtures; not a new live IDE roundtrip claim.
- `npm run build`: TypeScript and Vite passed. Existing large-chunk warning remains.

Native macOS/Linux and minimum-Node clean installations, process-kill recovery, actual busy-timeout contention, local IDE hook timing, clean public onboarding and browser UI interactions are not verified. No production data was migrated.

## Google Drive gate and unfinished work

Drive transport, durable outbox, deterministic event merge, cursor pagination, retry, OAuth and secure token storage are not implemented. There is no Drive connection to test or release yet. Proposed scope: `https://www.googleapis.com/auth/drive.appdata`; no Drive scope is currently requested or granted by this change.

Before live testing, configure a Google OAuth **Desktop app** client for the runtime with Drive API enabled, application-specific Drive scope and the appropriate production consent/audience configuration. The existing website Google sign-in client must not be assumed to be this desktop client. Its current production status has not been inspected. Supply configuration through private local settings, never tokens in chat or Git. A cross-platform OS credential-store implementation and its tests remain required before accepting refresh tokens.

Remaining implementation also includes authenticated loopback browser/extension bridge, complete per-project canonical provider selection, explicit import/migration, durable Drive cache/outbox and independent-account Drive tests. No rollout approval is requested while these gates remain open.

No npm rebuild, publication, deployment-triggering push, website/API deployment or hosted SQL execution was performed for this work. Future distribution must use a new version: 0.3.0 is already public and cannot be overwritten. Final license review, deployment approval and publication approval remain separate release gates.

References: [Node SQLite](https://nodejs.org/download/release/v22.17.0/docs/api/sqlite.html), [Drive application data](https://developers.google.com/workspace/drive/api/guides/appdata), [desktop OAuth](https://developers.google.com/identity/protocols/oauth2/native-app), [Drive change discovery](https://developers.google.com/workspace/drive/api/guides/manage-changes), [Drive quotas](https://developers.google.com/workspace/drive/api/guides/quotas).
