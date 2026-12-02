# Security maintenance

Keep passwords, service-role keys, scoped agent tokens, live MCP configurations,
private captures, and database backups out of Git and browser builds. The tracked
`.env` and MCP examples are templates; real credentials belong in ignored local
files or the hosting platform's secret settings. Rotate any credential disclosed
in chat, screenshots, logs, or Git history. Deleting a file does not revoke it.

## Review of 1 December 2026

Completed:

- Restricted Chrome extension local storage to `TRUSTED_CONTEXTS`. Capture tokens
  and queued transcripts remain available to its service worker and settings
  pages; content scripts use runtime messages. Status responses exclude secrets.
- Password changes in the optional self-hosted Python backend revoke all existing
  access/refresh sessions. Users must sign in again with the new password.
- Added anti-framing, content-type, and no-referrer headers for Vercel and nginx.
- Isolated Docker's Chroma service on a private internal vector network shared
  only with the API and worker. It has no published host port.
- Removed obsolete agent prompts, temporary reports, a session summary, an ad hoc
  test script, and duplicate SQL copies. Source migrations, environment examples,
  application tests, and setup documentation remain. Private tutorial captures
  and temporary audit tooling are ignored by Git and Docker.

Verification: npm advisory audit reported zero known vulnerabilities; 156
application/SQL/protocol tests, 35 extension tests, and 12 Python backend tests
passed. The frontend and both extension builds passed. A tracked-source scan
found no recognizable privileged Supabase JWTs, secret keys, private keys, or
GitHub tokens. This scan does not prove that Git history or external services
contain no secrets. Backend tests used Python 3.12 and dependencies satisfying
the package constraints, with Chroma pinned to the lockfile's 1.5.9 release;
the dependency audit separately checked the frozen Python lock export.

## Open dependency findings

The frozen Python dependency audit reports four distinct ChromaDB 1.5.9
advisories (five records because one advisory is duplicated):

- [CVE-2026-45829](https://github.com/advisories/GHSA-f4j7-r4q5-qw2c): code injection before authentication.
- [CVE-2026-45833](https://github.com/advisories/GHSA-36p7-vc44-83pf): code injection during collection updates.
- [CVE-2026-45831](https://github.com/advisories/GHSA-xph7-9rjv-w5fr): incorrectly scoped RBAC permissions.
- [CVE-2026-45830](https://github.com/advisories/GHSA-2wm9-hf6c-p5cr): missing collection authorization checks.

The advisory database lists no patched version, and PyPI's latest release was
1.5.9 at review time. Private networking reduces exposure; it does not patch
Chroma or protect against a compromised API/worker. Do not expose Chroma's HTTP
API to browsers, public networks, or untrusted clients. Application membership
and project checks remain mandatory. Recheck upstream advisories before enabling
the optional self-hosted vector service in an untrusted environment. The hosted
Supabase/Node deployment does not use Chroma.

No hosted penetration test, Git-history rewrite, credential rotation, running
Docker-network test, or cloud security-settings audit was completed by this
code review. Docker isolation was checked by parsing the Compose configuration;
Docker was not installed on the review machine.

## Repeat the checks

Run `npm audit`, `npm test`, `npm run test:extension`, `npm run build`, and
`npm run extension:build`. For Python, use the supported interpreter and frozen
environment described in `services/memory-api/README.md`, run `pytest`, and audit
the dependencies exported from `uv.lock` with `pip-audit`. Review rather than
automatically suppressing or applying major upgrades for any reported advisory.


## 3 December 2026 follow-up

Patched transitive cross-spawn 7.0.6 to 7.1.0 for GHSA-ghv9-86vm-4v8m (Windows batch-file command injection). npm audit after the update reports zero known vulnerabilities. npm/pnpm overrides and the tracked pnpm lock enforce the patched version.

Extension queue entries and duplicate tracking are now credential-bound. Legacy unbound entries are not uploaded under a replacement credential. Capture is acknowledged only after a conversation ID is returned. Regression coverage includes credential changes, concurrent captures, service-worker reinitialization and missing save acknowledgements. See docs/QA-2026-12-03.md for current scope and unresolved personal-project/Chroma limitations.
