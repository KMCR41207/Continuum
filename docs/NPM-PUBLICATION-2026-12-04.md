# npm publication verification — 4 December 2026

The owner explicitly authorized finalizing the proprietary license and publishing `@manicharan.reddy/continuum@0.3.0`. This does not authorize pushing application changes or deploying the website/API.

## Approved candidate

- License: `SEE LICENSE IN LICENSE.md`; royalty-free personal/internal business use, with unauthorized redistribution restricted. The copyright holder is identified through the authorized npm publisher account; no legal entity name was invented. Permission requests use the project's public issue channel.
- Third-party obligations: `THIRD_PARTY_NOTICES.md` includes the inspected runtime dependency closure's license/notice texts. Proprietary restrictions exclude third-party components.
- Standalone public setup and limitations: `docs/npm-README.md`, copied to the package README. No source checkout or custom backend is needed for direct personal-storage operations against a compatible schema.
- Built 14 JavaScript modules; 20 packaged files; 36,125 compressed bytes; three pinned direct dependencies.
- Tarball SHA-256: `2da46fd3805f56b112da3809e97966b5a1801872e0b770be8bf116a0d5800a93`.
- npm shasum: `df68b59798cabdd4605ea5984ea6dcb0a25fdc4e`.

## Actual checks

- Exact packed-file allowlist and recognized-secret/developer-path scan: passed. This is not an exhaustive secret audit.
- Fresh Windows installation into a disposable prefix: 15 packages installed successfully with scripts disabled.
- Installed CLI version and help: passed.
- Installed stdio MCP runtime: initialized, exposed 24 tools.
- All five packaged synchronization handlers passed controlled HTTP fixture requests: get_project_state, start_session, publish_progress, get_project_updates and end_session. This fixture is not a new hosted/IDE integration claim.
- Exact-tarball publication dry run: passed with matching shasum/integrity.
- Public registry lookup returned E404 for this version before publication.
- Saved npm authentication initially returned E401. The owner completed the official browser login; `npm whoami` confirmed `manicharan.reddy`.
- The first non-interactive publication stopped with EOTP. An interactive invocation preserved npm's official browser 2FA flow; the owner completed it. No password, token or security setting was automated.
- The hash-guarded `npm publish` of the exact inspected tarball exited **0**, printing `+ @manicharan.reddy/continuum@0.3.0` and a processing notice. No duplicate publication was submitted after this acknowledgement.
- Public checks after acknowledgement still returned E404 for version 0.3.0. Package-level metadata returned HTTP 200 with only `0.0.0-stage` and `latest: 0.0.0-stage`. This placeholder is not the reviewed runtime.
- The installed npm CLI lacked the `stage` command. A one-off official npm 11.21.3 invocation (no global/app dependency changes) ran `npm stage list @manicharan.reddy/continuum --json` and returned `[]`. There is no listed pending staged release to promote. Do not infer that another owner approval is required from the placeholder alone.
- The first fresh version-specific registry installation returned E404 while npm processed the upload. The subsequent public registry installation succeeded: **15 packages installed**, with scripts disabled, into a fresh disposable prefix.
- Public metadata now exposes **0.3.0** and `latest: 0.3.0`. Its shasum matches the inspected release. Downloaded the actual registry tarball and verified SHA-256 `2da46fd3805f56b112da3809e97966b5a1801872e0b770be8bf116a0d5800a93` (36,125 bytes), exactly matching the owner-reviewed tarball.
- The registry-installed CLI version/help and stdio MCP initialization passed: **24 tools**, all five synchronization handler fixture calls passed. The HTTP fixture remains distinct from production synchronization testing.

Evidence remains outside Git in ignored artifacts: `npm-release-pack.json`, `approved-release-validation.json`, the inspected tarball and disposable installation.

## Publication state

**Published and publicly verified.** Version 0.3.0 is public and the `latest` tag points to it. Actual public-tarball integrity, fresh registry installation and the registry-installed runtime checks passed. No duplicate publication, version bump or registry security change was needed. The initial processing/placeholder limitation above is resolved.

Package page: https://www.npmjs.com/package/@manicharan.reddy/continuum . Install with `npm install -g "@manicharan.reddy/continuum@0.3.0"`. For an archive without installation, use `npm pack "@manicharan.reddy/continuum@0.3.0"`.

Additional ignored evidence: `npm-public-registry-verification.json`, `npm-registry-release.tgz`, `npm-registry-runtime-validation.json` and the fresh `npm-registry-install-20261204` prefix. Earlier artifact reports labelled the installed-runtime harness as a local-tarball fixture; the invocation for this check explicitly selected the registry-installed prefix, and the installation command fetched the version by package name from registry.npmjs.org.

## Remaining product limits

The earlier explicit Codex/Cursor round trip remains verified. The 7 targeted synchronization regression tests and TypeScript checks passed after lifecycle fixes. Cursor logs show native hook execution, but its first chat response did not receive startup context in time. Codex hook trust and live recovery are incomplete. Two admin-provisioned QA users passed ordinary-user login, RLS/scoped isolation and concurrent REST transaction tests; this is not complete public signup or personal-storage onboarding. QA auth deletion succeeded; direct workspace cleanup/readback was denied (42501), so physical cascade cleanup is not independently confirmed. Native independent PostgreSQL backend identity and macOS/Linux installation remain unverified.

These limitations are disclosed in the package README. No migration checks were repeated. No application deployment, Git push or paid service was performed.
