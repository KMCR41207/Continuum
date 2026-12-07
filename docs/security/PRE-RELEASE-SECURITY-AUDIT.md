# Phase 2 security remediation — DRAFT review report

Updated 7 December 2026. Branch `security/phase2-2026-12-06`, based on `43221f5448251ce48b4e59588be26bf1dc20a7ec`. Owner approved local/staging fixes, meaningful commits, seven-day offline queue expiry, no automatic memory expiry, disconnect without content erasure, and separate confirmed erasure. No production access, hosted SQL, deployment, package publication, push or history rewrite occurred.

`fixed-verified` below means the stated source behavior has a passing local reproduction/regression. It does not mean that production, native PostgreSQL, real provider accounts or public distribution were verified. `changed-unverified` denotes remaining finding-level requirements despite passing component tests.

| ID | Status | Commits | Test evidence | Remaining owner action / limitation |
|---|---|---|---|---|
| F01 | changed-unverified | `c77d876`, `e9f7513` | Secret gate first failed for missing script, then passed synthetic credential/fingerprint tests; HEAD/staged scans found no recognized current secrets. | Revoke historical token, review events and rotate disclosed Supabase key privately. No rotation or production event access performed. History unchanged. CI has not run remotely. |
| F02 | fixed-verified, source | `08878bb` | Override/installed-version test failed on 7.1.0, passed on 7.1.1; real Windows stdio MCP process listed sync tools against loopback fixture; npm production audit returned zero advisories. | No npm artifact was rebuilt/published. Verify the approved release artifact separately when authorized. |
| F03 | changed-unverified | `c77d876`, `e9f7513` | Resolved-Compose gate rejects published ports/host networking/non-internal networks in fixtures. | Confirm whether optional stack is deployed; Docker unavailable locally, running isolation unverified, Chroma advisory unpatched. Guard is not a patch or proof against deliberate manual bypass. |
| F04 | fixed-verified, source | `c586402`, `20f9609`, `89b30b7` | Missing sync RPC reproduced compatible=true before fix. New PGlite checks reject missing tables/RPC/revision/RLS and accept complete schema. Desktop/mobile reject old schema-20 responses without sync marker. | Review/apply 022 in disposable Supabase before frontend. Hosted rollout not executed. See F04-STORAGE-ROLLOUT.md. |
| F05 | fixed-verified, source | `25b6a6d`, `7008569`, `c1d12f5` | Defaults test first failed on consent=true; no pre-opt-in upload, pause/revoke checks and update reconfirmation pass. Existing installers storing consent=true are blocked until new authorization. | Actual browser update/provider-session acceptance and provider permission remain unverified. Source capture policy was not redesigned. |
| F06 | changed-unverified overall; specified component tests pass | `78ca95d`, `5fe669f`, `0403eb9`, `0274e1b`, `e2ff4cf`, `706bb61`, `89b30b7` | New tests first failed for seven-day replay, local disconnect, erasure availability, offline OAuth cleanup and erasure after disconnect; corresponding retests pass. Disposable SQL owner/outsider/anon/shared-workspace denial and scoped erasure pass; browser typed confirmation passes. | Live Google deletion/revocation, native OS vault/ACL, independent replica cleanup and disposable hosted 023 remain unverified. Unknown-age legacy queues and legacy states without destination fingerprints need owner review/clear before rollout. Device-off retention and backups have disclosed limits. |
| F07 | fixed-verified, repository config only | `b48109b` | Header test failed without CSP; passes report-only CSP, no enforcing header and restrictive Permissions-Policy checks. | Not deployed. Review actual staging reports and browser behavior before enforcement; no report collector configured. |
| F08 | fixed-verified, source | `4599f69` | New test failed when configured/authenticated fields absent; configured, validating, invalid, offline and stale cases now pass. Successful capture uses a separate saved-ID acknowledgement. | Actual remote credential expiry/revocation and browser reload acceptance remain unverified. |
| F09 | fixed-verified, source | `0ca67cb`, `6a8bdf6` | Negative tests initially allowed control messages; now deny absent/foreign/content senders, malformed input and privacy controls, while trusted extension pages work. | Native Chrome/Firefox runtime acceptance remains to verify. |
| F10 | changed-unverified, drafts only | This documentation checkpoint | Draft factual inventory, threat model, incident runbook, legal checklist and provider options prepared. | Operator/contact/jurisdiction/hosting-log/backup-retention placeholders and legal/provider review still required. Existing public policy pages not finalized. |
| F11 | changed-unverified overall; local browser/diagnostic defects verified | `5455c19`, `a9be8a1` | Project and memory tests pass with deterministic local production-build fixtures; stale setup expectation corrected for intentional download flow. Safe MCP errors preserve auth/schema/network categories without provider exception text; two-agent SDK fixture passes. | Actual failed production MCP connection was not accessed or diagnosed in Phase 2. Real IDE hooks/account journeys and independent native DB concurrency remain unverified. |

## Red-to-green qualifications

The first process-launch fixture initially pointed at an unavailable loopback port; it was corrected to an isolated HTTP authentication fixture. The actual F02 failing assertion was the vulnerable installed/overridden version. F04's first draft SQL had a polymorphic-literal error, corrected before commit; complete-schema and denial tests then passed. F05's new consent test passed, but a broad attachment fixture still assumed the deliberately removed default: that was corrected in a separate follow-up commit without rewriting history. No failing assertion was removed.

Attachment change requested for review:

```diff
- delete state.captureFiles;
+ state.captureFiles = true; // Explicit opt-in replaces the deliberately removed default.
```

The `assert.deepEqual` attachment expectations (names, types, URLs), data-URL exclusion and message-content assertion remain unchanged. Fixture states now explicitly represent provider/consent/file opt-in. The tools-setup test intentionally changed its expected step from “Build the extension” to “Download the extension” because the product had already changed to versioned downloads; remaining navigation assertions were preserved.

## Executed checks

- Full unit/database regression before the last erasure edge cases: **248 passed / 45 files**. The expected negative Cursor-hook fixture prints its rejection while the suite passes.
- Full extension regression: **44 passed, zero failed**. Provider pages are DOM fixtures; no actual ChatGPT/Claude account was accessed.
- Targeted desktop/mobile workspace regression: **8 passed** (project history, relationship explorer, tools setup and typed erasure confirmation).
- Personal-storage desktop/mobile browser suite: **12 passed**, including schema-20-without-sync rejection. Fake account/database traffic only.
- Follow-up erasure/binding/Drive-runtime tests: **9 passed** after the edge-case fixes; TypeScript passes. Final whole-suite results are recorded below after completion.
- Chrome and Firefox source builds completed. Build output is ignored; no production ZIP was replaced or installed in a real signed-in browser. Unsigned Firefox remains a temporary developer build.
- Source secret scans passed with fingerprint-only output. Pattern scanning is bounded and not a proof that every secret is absent.
- npm production audit after F02: **0 advisories**. No dependency changes followed, so it was not needlessly repeated.

Final results on 7 December 2026: **250 unit/database tests passed across 45 files**, zero failures. Remaining six desktop/mobile workspace checks also passed; combined with the earlier eight, **14 workspace checks passed** without rerunning completed checks unnecessarily. **12 personal-storage browser tests** and **44 extension tests** passed. Production build/TypeScript completed through browser web-server builds; both Chrome/Firefox source builds completed. The build retains an existing large-chunk warning; no images/assets were removed. Docker is unavailable and was not installed. No test processes remain running after collection.

The final erasure follow-ups additionally preserve fail-closed disconnected bindings for gateways while allowing the explicit local filesystem-owner erasure path, and let a reauthenticated matching Google profile inspect disconnected metadata for project erasure. This does not silently reconnect a project or move it to another storage provider.

## Explicitly unverified / blocked

Production token revocation/events and service-key rotation; actual optional Chroma deployment; native Docker isolation; disposable hosted Supabase 022/023 and native independent-connection concurrency; actual Google/GitHub login and MFA/redirect dashboard configuration; live Drive OAuth/remote deletion/OS vault; other-device and backup erasure; real ChatGPT/Claude captures and browser restart/update journeys; actual Codex/Cursor hooks and the formerly failing configured MCP server; indirect prompt-injection resistance of agents; npm MFA/CI execution; provider capture permission and operator/legal approvals.

Production MCP checkpoints were not sent during Phase 2 because the owner prohibited production access. No persistence claim is made. The stable release and published artifacts are unchanged.

## Review gate

Stop after presenting this report. Phase 3, hosted staging SQL, push, deployment and publication each need their applicable approval. Current decision is not a production GO; the local checks support owner review and controlled staging only.
