# Continuum storage and MCP follow-up, 10 December 2026

Work is on the v0.4 completion branch. This remains a source preview.

- **Configured MCP:** Its loopback API was stopped. After starting the API, the checkout's project returned a project-scope denial and the authorized QA project returned revision 18. The authorized session ended with `persisted:true` at revision 19. A separate fresh Node stdio MCP process called `get_project_updates` after revision 18 and matched the exact checkpoint. This tests the existing credential and transport, not IDE lifecycle hooks. Keep the loopback API running for this configuration. Use a credential explicitly scoped to the intended project to access the checkout's binding.
- **Pairing and queue:** The browser sends the selected provider before the runtime issues a credential. A provider mismatch preserves the valid one-use code. The Drive bridge flag `--manage-queue --approve` enables the separate queue-clear action. It requires the exact project ID, refuses concurrent synchronization, and preserves other projects and stored records.
- **Restore and migration:** Local restore compares the logical backup with destination readback before commit. Native Drive restore verifies reconstructed event identities and payloads. Cloud transfer stays pending until the transport acknowledges the exact file. A wrong acknowledgement retains the same file ID for retry.

To migrate a native Drive backup offline into a clean Local destination, export it from the authorized Drive profile and keep the file private:

```powershell
continuum storage import-drive-backup --file PRIVATE_DRIVE_BACKUP.json --approve
```

The source remains intact. Existing destination projects and bindings are refused. The Local destination receives records, tombstones, and checkpoints with fresh credentials. The native backup retains the Drive event history. Export from a synced source if the goal is a current snapshot. If the Local data commit succeeds but writing the binding fails, run `continuum storage recover-restore --project PROJECT_UUID --approve` on that destination. Recovery checks the restored data against the saved fingerprint before reusing or rotating the binding.

Source commit `0475001`. All 32 targeted unit tests passed across six files, in groups of 9, 18 and 5. Both targeted Chromium dashboard cases reported pass, including wrong-provider recovery, Drive queue clearing and no hosted database requests. The Windows Playwright process stalled during preview teardown and was stopped after both cases reported pass. TypeScript and the fixture production build passed. These tests use disposable data and mock Drive transport. No live Google authorization or provider-based deletion was exercised.

Remaining work includes cross-provider migrations in other directions, same-installation provider cutover, provider-native relay for Local and Drive, and the rest of dashboard parity. Live Google acceptance requires the existing Continuum Desktop OAuth JSON and consent, with a second account and device for isolation and replication checks. Real installed IDE hooks, Chrome/Firefox website capture and restart, and fresh-account onboarding across all three providers still require verification. Public v0.4 packaging follows feature completion. No hosted SQL, deployment or publication was performed.
## Project setup and scoped MCP preview

From a checkout using the current source CLI, create a Local project. Use the returned project ID in the next command.

```powershell
continuum configure-storage --provider local --name "Example project" --approve
continuum project-link create --project PROJECT_UUID --origin http://127.0.0.1:5177 --approve
```

Set the origin to the site serving this checkout. Open the resulting URL, choose the client and permissions, and run the displayed command on the same device. Configure the client with the resulting MCP command and arguments. Include the returned project ID in the five synchronization tool calls.

```powershell
continuum project-client list --project PROJECT_UUID
continuum project-link rotate --project PROJECT_UUID --origin http://127.0.0.1:5177 --approve
continuum project-client revoke CONNECTION_UUID --project PROJECT_UUID --approve
```

Rotating or revoking the setup link blocks reuse of the old link. Revoke each existing client separately to end its access. The CLI records actual read and persisted publication times. A request to publish supplies an idempotency UUID. Reuse that UUID when retrying the same update.

| Path | Evidence |
| --- | --- |
| Local SQLite | Fresh temporary directory; schema and SQLite settings checked; write/readback through distinct handles. Two independent Windows Node stdio processes exercised all five sync tools. Publish returned persisted revision 1; retry returned the same checkpoint ID at revision 1. Session completion returned revision 2. A fresh reader matched both IDs and payloads and read only revision 2 incrementally. Read-only writes, wrong-project reads and revoked-client reads were denied. |
| Drive | Chromium dashboard fixture passed with a mock transport. Live OAuth, remote event persistence, expiry/reconnect, device exchange and independent Google accounts remain unverified. |
| Personal Supabase | The existing schema gate requires migration 022 compatibility and synchronization objects. No fresh separate Supabase project was verified in this pass. The earlier QA revision 19 concerns the existing scoped MCP connection. |
| IDE and web | Local stdio configuration instructions cover Codex, Cursor, Claude Code and Kiro. Actual installed IDEs and lifecycle hooks remain unverified for this setup. ChatGPT and Claude web need an authorized remote MCP path. Remote OAuth and Drive/Supabase project links remain unfinished. |

`npm.cmd test -- tests/unit/local-project-connection.test.ts tests/unit/local-storage.test.ts` passed 6/6. `playwright test --config playwright.runtime.config.ts` passed 3/3 on Windows and exited cleanly. TypeScript and the production-mode Vite build passed with the existing bundle-size warning. No live provider or installed IDE acceptance was inferred from fixture results.
