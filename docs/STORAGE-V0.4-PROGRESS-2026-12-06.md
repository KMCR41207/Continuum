# Storage v0.4.0 progress — 6 December 2026

> Subsequent owner-approved website/API deployment completed on 6 December: [actual production checks and retained limitations](PRODUCTION-DEPLOYMENT-2026-12-06.md). The no-push/no-deployment statements below describe this earlier implementation checkpoint. v0.4.0 and Drive public availability remain incomplete; npm was not published.

**Incomplete, source preview only.** Public npm 0.3.0 and production services are unchanged. No hosted SQL, push, deployment or npm publication occurred. This report supersedes the 5 December preview descriptions where they differ.

## Provider completion matrix

| Capability | Local SQLite | Google Drive | Personal Supabase |
| --- | --- | --- | --- |
| Canonical per-project routing | Implemented; fixtures pass | Implemented; fixtures pass | Existing routing retained; regression fixtures pass |
| Five synchronization operations | SQLite integration and independent-process tests pass | Durable cache/outbox and transport fixtures pass | Existing implementation retained; no new live hosted claim |
| Conversations and appending | Implemented | Cache/events implemented; stable identity across offline devices tested | Existing implementation retained |
| Memories | Proposal, owner approval, approved retrieval | Proposal/replication; owner approval workflow incomplete | Existing implementation retained |
| Files and preferences | Validated records, 10 MiB file limit | Validated immutable events and cache | Existing implementation retained |
| Browser | Approved loopback pairing; actual local browser acceptance passed | Not yet integrated | Existing hosted paths retained |
| Extension acceptance | Pending | Pending | No new live capture verification |
| Export/restoration | Schema-2 logical export and clean-runtime restoration tested | Import/export/migration unfinished | Existing paths; no new restoration claim |
| Cross-device | Not provided | Source implementation; live Google/device acceptance pending | Existing hosted implementation |
| Public release | Source preview | Unavailable publicly; Google audience remains Testing | Existing public release |

## Local source commands and protections

```text
continuum configure-storage --provider local --approve --name "My project"
continuum sync bind PROJECT_UUID
continuum storage bridge --project PROJECT_UUID --origin https://YOUR_WEBSITE_ORIGIN --capture --write --approve
continuum storage export --project PROJECT_UUID
continuum storage restore --file PRIVATE_BACKUP.json --approve
```

Keep the bridge running and open `/local` on the approved origin. Its private pairing code is one-use and expires after five minutes. Tokens have separate retrieval/writing/capture permissions. Host, exact origin, bearer credentials and project scope are checked. The service listens only on 127.0.0.1, with no arbitrary filesystem endpoint. Existing approved clients can reconnect after runtime restart; browser credentials are tab-session scoped. Use `storage clients` and `storage revoke --project UUID --id CLIENT_ID --approve` for revocation.

Actual isolated Chromium acceptance against the real local SQLite/HTTP service covered pairing, conversation import/readback, pending memory, owner approval/readback, reload, status and disconnect, with no browser runtime errors. It does not establish production HTTPS local-network permission compatibility, real extension capture or real IDE hooks.

Store exported JSON outside Git. Restoration validates schema, record scope, attachments and complete revision sequences; it preserves record IDs and checkpoints and creates fresh credentials. Existing projects/bindings are rejected. Historical checkpoint identities remain revoked; active sessions and old credentials are not restored. Conflicting imports roll back without modifying existing projects. This is restoration into a clean runtime, not provider migration or an in-place merge. Bind the returned project UUID afterward. Cross-file recovery if configuration writing fails after database restoration is still unfinished: retain the database and stop rather than deleting data.

SQLite schema 2 uses WAL, foreign keys, prepared statements, a finite busy timeout and short transactions. Attachments remain size-bounded database records. Device-only storage needs backups; logical deletion does not promise forensic erasure. Local operations do not upload data to the hosted backend.

## Drive private source preview

```text
continuum drive connect --client-file PRIVATE_DESKTOP_CLIENT.json
continuum configure-storage --provider drive --approve --name "My Drive project"
continuum sync bind PROJECT_UUID
continuum sync start --agent codex
continuum sync publish PRIVATE_PROGRESS.json --agent codex
continuum drive sync --project PROJECT_UUID
```

On a second device, authorize the same Google account, then run `drive join --project UUID --approve` and `sync bind UUID`. Joining requires discovery of a project event already published by the first device. An existing canonical binding cannot be overwritten. Public users should not need their own Cloud project; distributing the shared public client and production OAuth acceptance remain release gates.

OAuth uses the system browser, PKCE, state checking and a loopback callback, requesting only `drive.appdata`. Refresh tokens/private client configuration use Windows Credential Manager, macOS Keychain or Linux Secret Service, with no plaintext fallback. A disposable native Windows store write/read/delete test passed; macOS/Linux native stores remain unverified.

Immutable Drive JSON events use stable IDs, schema/account/project validation and bounded downloads. The live SQLite database/WAL/SHM is never uploaded. A progress write and its durable outbox entry share one local transaction before network work. Upload IDs survive retry; transport acknowledgement requires exact readback. Pagination, bounded backoff, duplicates, cursor expiry/rescan, retained concurrent record heads and tombstones have fixture coverage. Account caches and scoped credentials prevent silent account/project/provider fallback.

Drive revisions are local ingestion cursors, not global transactions. MCP reads retain array/object response shapes. Write acknowledgements separate local persistence from pending cloud work. Sync is attempted on requests or explicit `drive sync`; no always-running background daemon is claimed. Actual Google file persistence, independent accounts/devices, hook deadlines, revocation and offline recovery are unverified. Drive browser/extension pairing, owner memory approval, settings management and provider migration are incomplete.

## Actual checks

- Selected broad regression: **13 files, 34 tests passed, 0 failed**, including existing project-sync/queue/MCP and personal-storage fixtures.
- After conversation identity changes: cache/runtime/restoration selection, **13 passed, 0 failed**.
- After expired-cursor recovery: cache/transport selection, **13 passed, 0 failed**. Selections overlap; do not sum them.
- Native Node imports of OAuth, transport and cache passed. Two independent native Node processes retained separate progress/outbox writes in the Windows cache test.
- TypeScript and Vite build passed; the existing large-chunk warning remains. No visual assets were removed.

These results are fixtures/local integration, except the explicitly described browser and Windows credential-store checks. They do not establish live Google access, public onboarding, macOS/Linux acceptance or automatic IDE synchronization.

## Current blockers and remaining work

No matching OAuth JSON was found in Downloads or by OAuth/client-secret filenames in Documents/Desktop. Chrome window capture failed twice, including one recovery attempt (`computer-use request timed out: get_window_state`), so computer-control attempts stopped. The existing Cloud project and Web client were not changed. Supply/download the existing **Continuum Desktop** JSON to a private local path for live testing; do not paste its contents into chat. Google consent remains an owner action.

Google's existing External/Testing audience is not public release readiness. Independent Google accounts, actual Drive files, cross-device exchange, browser/extension integration, restoration kill/recovery, supported IDE hooks, explicit provider migration, privacy/terms/license review and clean v0.4 distribution remain required. The npm build script still targets 0.3.0 and must be changed before preparing new artifacts. No new npm artifact was built, and no deployment/publication approval is being requested while these gates remain open.

The connected Continuum `get_project_state` request failed without persistence acknowledgement during this continuation; it is not reported as synchronized.
