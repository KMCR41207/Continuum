# Setup flow and Help walkthrough — 4 December 2026

## Completed locally

- Added a public `/help` page reachable before sign-in/storage setup, plus public navigation, workspace Help navigation and links from Tools setup and Docs.
- Added written account/storage, project/scope, public npm installation, private CLI login, binding, IDE registration/trust, verification and troubleshooting steps.
- Embedded an **89.04-second real website recording**, English WebVTT captions (11 cues) and a poster extracted from the recording. Video uses native controls and `preload="none"`; existing imagery/animations were preserved.
- Media: `public/help/continuum-setup-0.3.0.webm`, `.vtt` and `-poster.jpg`. No generated website footage, voice model or paid video service was used.
- Corrected obsolete unpublished-package/repository-clone instructions, PowerShell npm quoting, progress Writing requirements, hook-removal examples and the distinction between optional extraction workers and synchronous project sharing.
- Gave Tools setup selectors explicit accessible names. The first partial recording failed to identify the IDE selector; it was discarded, the label was fixed, and the successful flow was recorded again. The final cut avoids duplicate burned-in captions and gives each chapter a reading pause.
- Updated the permission label to include project progress and kept the existing browser test selector compatible.
- Excluded Help media from the Vercel SPA rewrite and supplied video/caption MIME headers. This is locally verified configuration, not a claim of deployed Vercel behavior.

## Actual live flow

Used the real local React website connected to target Supabase project `vqpgclsyyivozgmgoueg`, with a disposable QA account and workspace. No provider responses or application pages were mocked.

Five final verification groups passed:

1. Website-created workspace and project persisted under ordinary-user RLS.
2. Website-created project-scoped Retrieval/Writing credential passed its actual connection test.
3. The registry-installed 0.3.0 CLI privately configured the selected storage, logged in, registered a device, bound the project, diagnosed the connection, started a session, published progress and pulled the persisted revision.
4. The website displayed that actual CLI-persisted revision 1.
5. No uncaught browser runtime errors occurred during the recorded flow.

Authentication provisioning and private CLI prompts ran off-screen. The recording never reveals the credential: its input remained password-masked and visible page text was checked against the token. No storage state, HAR or trace containing the real QA session was published. Private CLI state/raw captures were removed by a path-guarded cleanup; each disposable auth-user deletion was acknowledged. Physical database cascade cleanup was not independently re-audited.

## Checks

- `node node_modules/@playwright/test/cli.js test --config playwright.help.config.ts`: **6 passed, 0 failed** across desktop/mobile. Covers public accessibility, commands/permissions, chapter navigation, overflow, video metadata/decoding, caption timing, real ZIP signatures and current Docs links.
- `tests/unit/help-routing.test.ts`: **1 passed, 0 failed**. Checks Help navigation versus static media rewrite exclusions and MIME headers.
- `npm run build`: **passed**, including TypeScript. Existing >500 kB chunk warnings remain; no assets were deleted to hide them.
- Inspected actual video frames and mobile Help/command screenshots. Corrected caption end timing to match the encoded video duration.

Ignored evidence: `artifacts/help-flow-results.json`, `artifacts/help-recording/review/` and browser test output. No full application regression suite or new npm artifact validation was repeated for this website-only change.

## Limits and deployment

This verifies the stated setup path, not every feature or integration. Public signup/email delivery, creating a new personal Supabase project/schema, native IDE trust dialogs, every provider's browser capture and complete automatic IDE lifecycle behavior remain outside the recorded verification. The Help page explicitly distinguishes these limits from verified explicit sharing. The account was admin-provisioned/confirmed for recording; the guide does not present that as a public signup test.

The published npm package is unchanged. No hosted migration, backend change, npm publication, Git push or production deployment was performed for this work. Website deployment remains subject to the owner's previously required separate approval. Preview the prepared Help page locally at `http://127.0.0.1:5184/help`; sign-in is not required to watch it.

Logical implementation commits: `f8753a8` (Help/video/media routing/tests) and `b5be7bd` (public setup and scope instructions).
