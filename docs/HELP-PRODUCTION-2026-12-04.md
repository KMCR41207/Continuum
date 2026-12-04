# Help production deployment — 4 December 2026

Owner authorized deployment after reviewing the completed Help work. Vercel project `continuum` (`prj_sRhU9wQqiT2qRfPABwrW176Fqvef`) in `kmcr41207s-projects` remains on its existing Hobby plan.

- Production: https://continuum-omega-gold.vercel.app/help
- Deployment: `dpl_6SDZZmmEiisCsahJHcTHQ56FoEfA`, **READY**, no alias error.
- Deployed source: `92334345be6beff8e5f37df1147e33799d2be35d`.
- Git source pushed to `release/help-walkthrough-20261204`; no pull request and no main-branch push. This avoids triggering an unrelated Render deployment.
- Vercel built the committed source with its existing production configuration. Build completed in 9 seconds; the existing large-chunk warning remains.

## Actual production checks

`node node_modules/@playwright/test/cli.js test --config artifacts/playwright.help-production.config.ts`: **6 passed, 0 failed (15.6 seconds)** on desktop and mobile, against the public production domain. Covers unauthenticated Help, command/permission guidance, chapter navigation, horizontal overflow, uncaught page errors, video metadata/decoding, caption timing, ZIP signatures and updated Docs links.

`node artifacts/verify-help-production.mjs`: **all 5 asset integrity checks passed**, plus video byte-range streaming passed. SHA-256 of downloaded video, captions, poster and both extension ZIPs exactly matches the reviewed local files. Responses returned HTTP 200 and correct MIME types. Video range request returned HTTP 206 and exactly 128 requested bytes.

The live video is 89.04 seconds; credential entry is excluded. These checks do not establish every application feature, full public signup/personal-database provisioning or automatic IDE lifecycle behavior. Earlier walkthrough limitations still apply.

No Render/API deployment, npm publication, hosted SQL or user configuration changes were performed. The existing Vercel CLI login was expired; deployment succeeded through the authenticated Vercel connector instead. No credential changes were needed.

This deployment result supersedes the walkthrough report's earlier approval-pending statement. Local browser configuration and verification scripts remain ignored under `artifacts/`.
