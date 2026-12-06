# Approved production deployment — 6 December 2026

The owner explicitly approved pushing reviewed merge `e65cf01abfdd26b65829ae58c809cc9d00947826` to main and deploying its full scope. The initial automatic approval rejection was respected; the push was retried only after that exact owner confirmation.

The normal fast-forward push succeeded. Both Git histories were retained, without a force push. The reconciled tree is identical to the tested local parent; no source changes were introduced by reconciliation. Unrelated untracked files and private artifacts were not included.

## Actual production results

| Target | Result | Deployed application commit |
| --- | --- | --- |
| [Website](https://continuum-omega-gold.vercel.app) | Vercel READY, production alias assigned | `e65cf01abfdd26b65829ae58c809cc9d00947826` |
| [API](https://continuum-api-zr3h.onrender.com/health) | Render live, configured=true | `e65cf01abfdd26b65829ae58c809cc9d00947826` |

Vercel deployment: `dpl_8hbe7JQaHuTxupMJF3UpnN5X437V`.
Render deployment: `dep-dcamomcs728c73954nv0`, existing free continuum-api service. Both deployments were automatically triggered by the approved main push; no redundant manual deployment was triggered.

## Executed checks

- Reconciled production build: TypeScript/Vite passed, existing large-chunk warning retained.
- Selected release regression: 7 files, **32 passed, 0 failed**.
- Actual public desktop/mobile browser suite: **8 passed, 0 failed** in 44.5 seconds, one worker. Covered help instructions, playable videos, caption timings, posters, responsive overflow and real extension archive responses.
- Additional production smoke script: **12 passed**. Public HTML/JavaScript loaded the Local route; Chrome and Firefox ZIP SHA-256 digests matched committed archives; API health returned configured=true; all five sync routes recognized requests and denied missing credentials with 401/Token required; `/local` rendered without hosted login; a failed OAuth callback offered retry and returned to `/signin`; no page errors occurred in those Local/callback tests.
- Initial smoke assertion comparing local and hosted bundle filenames failed. That assertion was invalid because production build-time environment differs from the local build. It was replaced with actual deployment commit evidence, live bundle loading and functional page checks; no application fix was required.
- Render error-log query since the live transition returned no entries. Vercel error/fatal runtime-log query returned no entries. Static-site runtime logs are not proof of every browser session being error-free.

Browser test processes exited. No npm package was built/published, no SQL was executed and no paid resources were enabled.

## Limits retained

This deploy is **not** a completed public v0.4.0 storage release. Local remains a source-runtime preview; Drive remains private testing/unavailable publicly. npm 0.3.0 is unchanged. Live Drive consent, private Desktop configuration, independent Google accounts/devices, Drive browser/extension integration, owner memory approval and provider migration remain incomplete.

The connected Continuum `get_project_state` call still failed without persistence acknowledgement after the API became live. Only API route recognition and missing-token denial passed; authenticated MCP synchronization is not claimed. No real user login/signup or cross-agent publication was performed in this deployment verification.

Earlier [storage implementation checkpoint](STORAGE-V0.4-PROGRESS-2026-12-06.md) statements that production was unchanged describe the pre-approval state and are superseded by this deployment report.
