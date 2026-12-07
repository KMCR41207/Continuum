# v0.4 storage completion sprint — 7 December 2026

**Incomplete; source branch only. Not a public v0.4 release.**

Branch: `feature/v0.4-completion-2026-12-07`, based on `60051b8`.
The existing security branch is preserved. No hosted SQL (including 022/023),
production access, push, deployment or npm publication was performed for this sprint.
The published 0.3.0 package does not contain these source changes.

This supplements the [6 December baseline](STORAGE-V0.4-PROGRESS-2026-12-06.md).
Earlier production/Google claims are not evidence for this branch's new features.

## Three-provider completion matrix

Legend: **V** implemented and verified in the environment described; **U** implemented
but live acceptance unverified; **P** partially implemented; **N** not implemented.
“V, cache” never means actual Google verification. Supabase entries reuse earlier
evidence; unchanged hosted tests were not repeated.

| Capability | Local SQLite | Google Drive | Personal Supabase |
| --- | --- | --- | --- |
| Canonical project binding / no fallback | V, local integration | V, account-cache fixtures; U live account | Existing implementation; U this sprint |
| Conversation storage, append, duplicate prevention | V, SQLite + native browser + extension transport | V, cache/browser; U Google persistence | Existing implementation; U live capture |
| Pending memories, owner approve/reject, approved retrieval | V, native browser and permission tests | V, two-cache owner review replication + browser; U live Google | Existing implementation; U this sprint |
| Files / preferences | V, native browser save/read and file download | V, cache/browser; U live Google | Existing implementation; U this sprint |
| Search / project context | V, scoped runtime | V, cache/runtime; U live Google | Existing implementation |
| Website integration | P, expanded paired `/local` workspace | P, same workspace and explicit provider pairing | Existing `/app` path retained |
| Existing `/app` dashboard parity | P, separate runtime workspace; not a full shared-dashboard conversion | P, same limitation | Existing implementation |
| Browser-extension pairing / transport | V, unpacked Chromium native fetch, synthetic conversation | U, pairing and adapter code; no native Drive extension acceptance | Existing implementation |
| Live ChatGPT / Claude capture, pause, long chats, attachments | U, existing consent/parser tests are not live acceptance | U | U this sprint |
| Firefox runtime / optional-host permission UI | U | U | U this sprint |
| Five MCP synchronization tools | V, independent native stdio processes, separate credentials, fresh process, scope denial/revocation | V, cache fixtures; U live IDE/Google | Existing hosted evidence, not rerun |
| Automatic Codex/Cursor/Claude/Kiro hooks | U, not tested in actual IDE sessions | U | U this sprint |
| Offline / restart recovery | V, SQLite/cache tests and runtime restart browser reload | V, fake-cloud offline/restart/conflict tests; U actual devices | Existing queue implementation |
| Full browser restart acceptance | U, reload tested; native browser relaunch not tested | U | U this sprint |
| Export | V, schema-2 logical export + browser download | P, logical cache snapshot; not a consistent cloud backup | Existing implementation |
| Restoration / failed binding recovery | V, clean Local restore, failure injection and recovery | P, exported logical snapshot can restore to Local; no Drive restore | U this sprint |
| Explicit verified provider migration | N | N | N |
| Settings / disconnect / erasure | P, browser disconnect, CLI project erase; no new browser erase flow | P, CLI profile/scope controls, browser status; U real Google revocation/erase | Existing implementation |
| Chat Links relay | N, clearly disclosed; no Supabase fallback | N, clearly disclosed | Existing implementation |
| Fresh public user journey | P, signed-out choice/pairing verified locally | P, source OAuth flow; live consent unavailable | U this sprint |
| macOS / Linux native acceptance | U | U, OS-store adapters exist | U this sprint |

## Implemented changes and commits

- `5772943`: owner Drive review events replicate approval/rejection. Ordinary agent
  calls cannot self-approve. Shared bridge accepts an explicitly selected Drive
  adapter with a separate owner-review capability. Added Drive bridge/review/export CLI paths.
- `3f8d46b`: extension Local/Drive pairing validates the selected provider and resets
  consent, auto capture and file capture to OFF. No silent capture authorization.
- `7f01a15`: scoped `--backup` bridge capability; recoverable Local restoration
  journal. Journal stores only project ID, backup fingerprint and start time.
  It contains no content or credential. Existing projects/bindings are not overwritten.
- `3bddd85`: website workspace for conversations, memory review, files, preferences,
  context, activity, permissions and backup. Signed-out Local/Drive users can reach
  setup without a personal Supabase account. Optional remembered browser credential
  is explicitly selected; default storage remains tab-session scoped.
- `dddbd99`: extension endpoint requires the bridge's exact `127.0.0.1` host;
  unpacked Chromium transport acceptance test added. `localhost` is rejected early
  rather than failing later against the bridge's strict Host check.
- `455a3cf`: independent native stdio MCP process handoff/readback/revocation test.
- `126fc0b`: negative checks for browser review/backup without owner capability;
  recovery command included in CLI help.

## Actual tests

| Command | Actual result and limits |
| --- | --- |
| `npx.cmd vitest run tests/unit/local-storage.test.ts tests/unit/local-records.test.ts tests/unit/local-bridge.test.ts tests/unit/local-restore.test.ts tests/unit/drive-cache.test.ts tests/unit/drive-runtime.test.ts tests/unit/storage-bindings.test.ts tests/unit/storage-privacy.test.ts tests/unit/project-sync-mcp.test.ts --configLoader runner --maxWorkers 1` | **33 passed, 9 files.** Local integration, independent process writes, fake Drive cloud and disposable SQL fixture tests; no hosted database or real Google acceptance. |
| `npx.cmd vitest run tests/unit/local-mcp-process.test.ts --configLoader runner --maxWorkers 1` | **1 passed.** Actual independent Node stdio MCP processes with distinct disposable project credentials. All five tools exercised; fresh-process readback, cross-project denial and credential revocation. No actual IDE hooks. |
| `npx.cmd vitest run tests/unit/local-bridge.test.ts --configLoader runner --maxWorkers 1` | **2 passed** after adding negative review/backup assertions. Overlaps the 33-test selection; do not add again. |
| `node --test tests/extension/runtime-pairing.test.mjs` | **1 passed.** Pairing helper/provider binding/capture-off validation. |
| `npx.cmd playwright test --config playwright.runtime.config.ts` | **4 passed.** Two native browser journeys (Local and Drive cache), one unpacked Chromium extension transport test, one signed-out onboarding path. |
| `npm.cmd run build` | **Passed**, TypeScript plus Vite. Existing large-chunk warning remains; no assets removed. Final CLI-help addition also passed `npx.cmd tsc --noEmit`. |

Browser journeys cover conversation append/readback, pending memory approval, approved
readback, preferences, file upload/list/download, export, bridge restart/browser reload
and disconnect with content retained. The extension test pregrants loopback permission
in a disposable manifest and calls the real extension API with synthetic conversation
data. It does **not** test optional-permission prompts, background consent gating,
actual provider DOM, Google authorization, or the installed user's extension.

Initial browser selection failed because the implicit select label included option
text. An explicit label/control association fixed it. Early runs passed assertions
but hung during managed preview shutdown and were interrupted; they were not counted
as passing suites. Running against a separately managed preview completed with exit 0.

To reproduce browser tests: build this branch, start a local preview on
`http://127.0.0.1:5177`, run the Playwright command above, and stop that preview afterward.
Use disposable data only. Test traces/videos/screenshots are disabled to avoid writing credentials.

## Source usage and recovery

The source CLI supports the following owner-approved, project-scoped commands:

```text
continuum storage bridge --project UUID --origin EXACT_WEBSITE_OR_EXTENSION_ORIGIN --capture --write --review --backup --approve
continuum drive bridge --project UUID --origin EXACT_WEBSITE_OR_EXTENSION_ORIGIN --capture --write --review --backup --approve
continuum drive review-memory --project UUID --id MEMORY_UUID --status approved --approve
continuum drive export --project UUID
continuum storage restore --file PRIVATE_BACKUP.json --approve
continuum storage recover-restore --project UUID --approve
```

Run only the bridge for the project's canonical provider. Each extra flag approves a
different capability; omit capabilities a client does not need. Pairing codes expire
after five minutes and work once. Pair the website and extension independently.
Restart the bridge with the other exact origin to generate that client's code;
previous approved client origins remain checked against their own scoped credentials.

Recovery verifies the private journal fingerprint against the restored database,
rotates orphan credentials or preserves an already valid Local binding, and keeps
stored content. If content changed after the failed restore, it refuses automatic
recovery and requires review. Do not delete SQLite or retry a fresh restore over it.
Tests inject a binding write failure and an interruption after a successful file write;
they do not prove every possible OS/power-loss failure.

## Blockers and next acceptance steps

1. **Actual Drive OAuth/files:** no matching Desktop OAuth JSON was found in Downloads
   or by client-secret/OAuth filenames in Documents/Desktop. The owner said its path
   is unknown. Download the JSON for the **existing Continuum Desktop** client to a
   private local location; do not recreate the Cloud project or paste secrets into
   chat/Git. Complete Google consent in the system browser when prompted. Live file
   create/read/update/delete and account reconnection tests remain blocked.
2. **Technical work still unfinished:** Drive-native import/restoration, explicit
   verified provider migration, full existing `/app` provider parity, Local/Drive
   relay channels, complete browser storage-management actions and public distribution.
   These are implementation gaps, not credential blockers.
3. **Live acceptance outstanding:** actual Chrome/Firefox chat capture, long chats,
   attachment references, browser relaunch, two devices/accounts, fresh public users,
   macOS/Linux, production HTTPS local-network permission, and automatic supported IDE hooks.
4. **Connected MCP:** the prior configured `get_project_state` failure remains
   unresolved. This sprint's isolated stdio success does not identify that production
   configuration failure or establish a persisted checkpoint there. Do not repeatedly
   retry it or claim automatic synchronization from a manual fixture call.
5. **Release gates:** retain separate approval for production/publishing and coordinated
   review for 022/023. Existing npm 0.3.0 is unchanged. Do not advertise v0.4 as complete
   or ask public users to run these unreleased commands from the old package.
