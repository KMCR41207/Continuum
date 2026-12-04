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

Source and media commits: `2720de0`, `750ffa5`, `f3b1c81`, `20a0ea1`. Production verification will be appended after website rollout.
