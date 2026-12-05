# Separate setup videos — 5 December 2026

Three real browser recordings are embedded in public Help and the matching Tools Setup tab. The existing complete walkthrough is preserved. Each video has English WebVTT captions, an actual-frame poster, downloads, written steps and explicit verification limits. Native controls and `preload="none"` avoid downloading videos before use.

| Setup | Encoded duration | Captions | Actual recorded/verified actions |
| --- | --- | --- | --- |
| Extension | 76.72 seconds | 8 | Live website ZIP download; scoped credential creation/test; actual published 0.2.5 extension loaded in an isolated Chromium profile; Settings connection test, destination project and capture preferences |
| MCP / IDE | 73.56 seconds | 9 | Live project-specific commands for Codex, Cursor, Claude Code and Kiro; scoped credential test; registry-installed CLI login/bind/diagnose/publish/pull off-screen; actual revision 1 displayed in Projects |
| Connectors | 55.56 seconds | 7 | Live permission/history/project selection; credential creation/test; actual UI revocation of a disposable credential |

Recordings used https://continuum-omega-gold.vercel.app with an admin-provisioned disposable confirmed user and workspace. Authentication and storage sessions were configured privately. Secret tokens remained password-masked; visible text and captions were checked against issued tokens. No secrets or browser state are committed. Temporary browser/CLI state and raw captures were removed, and disposable auth-user deletion was acknowledged. Physical cascade cleanup was not independently re-audited.

## Discovered setup mismatches corrected

- The extension's existing `list_projects` path requires Retrieval. A Capture-only token passed validation but could not populate the project picker. The guide now explicitly requires project-scoped Capture + Retrieval for that picker, restricted conversation history, Writing off and Global access off. No database authorization or extension runtime was weakened or changed.
- Personal-storage extension instructions now distinguish the Supabase destination/public key from the Continuum website address and explain automatic settings saves.
- The Connections dialog still recommended repository paths and old environment-variable setup. It now uses the published CLI and links to project-specific Tools Setup.
- Captions were visually reviewed and adjusted for wrapping, positioning and responsive sizing after initial clipping was discovered.

## Actual local validation

- Three credential connection tests passed; real extension Settings connected and selected the scoped project.
- Published registry CLI saved a checkpoint with `persisted: true`; incremental pull returned revision 1; the actual website displayed it.
- Disposable read-only credential revocation succeeded in the UI.
- Desktop/mobile Help suite: **8 passed, 0 failed (14.5 seconds)**. Covers all four videos, caption timing, decoding, posters, step instructions, navigation, overflow and extension ZIP signatures.
- Media routing unit test: **1 passed, 0 failed**.
- Final `npm run build`: **passed**, including TypeScript; existing large-chunk warnings remain.
- Inspected actual video frames and mobile rendering. No new dependencies, generated footage, additional models or paid services.

## Limits

This is not a public email-signup or fresh personal-database provisioning test. Browser native file-picker loading, provider sign-in/capture, actual IDE trust/registration dialogs and automatic IDE lifecycle hooks are not demonstrated. CLI actions ran privately; the footage shows website commands and persisted results. The videos and written instructions state these limits. The extension, npm package, backend and hosted SQL are unchanged.

## Production rollout and final checks

Production is **READY** at https://continuum-omega-gold.vercel.app/help. Individual chapters: `#video-extension`, `#video-mcp`, `#video-connectors`. The same videos appear in their corresponding authenticated Tools Setup tabs.

- Final deployment: `dpl_5fozGuK5bsam1Wxs5mimojpuQthE`, source `389c001dc08a1c3d4b6451576b95ebbac0e88c12`, no alias error.
- Production desktop/mobile Help suite: **8 passed, 0 failed (36.0 seconds)**. The focused setup test plays each video and confirms advancing playback, decoded width, caption timing, posters and five written steps.
- Actual authenticated production Tools Setup: **all 3 video tabs passed**, one selected player at a time, no uncaught page errors. Narrow-screen check passed with viewport and document width both **390px**, no overflowing elements. Disposable QA auth-user deletion was acknowledged.
- All **9 new media assets** downloaded with correct MIME types and exactly matching SHA-256 values; all **3 video byte-range requests passed** (HTTP 206, 128 bytes). This integrity verification was on the initial video deployment `dpl_9mMBXkQmo6byX41AvbU9trH9iUGG`; media files were unchanged by the final CSS correction.
- Initial production metadata-only tests failed for off-screen players. Switching the test to bring the player into view and verify actual playback resolved the test failure without changing or re-encoding the media.
- Authenticated mobile verification discovered existing CLI command content expanding the Tools Setup grid to 762px. Grid children can now shrink, command blocks scroll inside their cards and inline commands wrap. No content or images were deleted. The fix passed locally and then on the final production deployment.
- Final TypeScript/production build passed after the correction. The existing large-chunk warning remains.

Source/media/verification commits: `2720de0`, `750ffa5`, `f3b1c81`, `20a0ea1`, `22609b0`, `389c001`. They were pushed to `release/help-walkthrough-20261204`; no main-branch push or pull request. Render, npm and hosted schema were not changed.
