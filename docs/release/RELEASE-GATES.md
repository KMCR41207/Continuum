# Security release gates — DRAFT, Phase 3 not authorized

No production changes, hosted SQL, npm publication, history rewriting or deployment are authorized by Phase 2. Current work remains on `security/phase2-2026-12-06`, based on `43221f5`.

| Gate | Required before release |
|---|---|
| Credentials | Owner revokes historical token, reviews events, rotates disclosed service-role key privately in host settings and verifies old-token denial. |
| Schema | Review 022/023 on disposable Supabase with actual authenticated clients and isolation checks; migration first, frontend second. Follow `../security/F04-STORAGE-ROLLOUT.md`; do not blindly replay migrations. |
| Authentication / sync | Disposable real Google/GitHub sign-in and independent Codex/Cursor lifecycle/context/publication tests; no success claim from health endpoints or fixtures alone. |
| Storage lifecycle | Validate local disconnect → retained content → confirmed erasure; Drive account/profile isolation and disconnected peers; authenticated unshared-workspace erasure and denial cases. Backups are not silently erased. |
| Dependencies / vectors | Patched production dependency tree, guarded resolved Compose configuration and native running-network verification. Chroma advisory remains open: no public exposure. |
| Web | Review report-only CSP violations on staging, preserve required login/download behavior, and separately approve any enforcement. No collection endpoint for CSP reports is configured in Phase 2. |
| Extension | Reconfirm consent after update, no pre-consent capture, separate authentication/capture acknowledgement, status expiry and sender-denial tests. Verify actual supported browsers/sites where permission allows. |
| Legal / operations | Fill operator/contact/jurisdiction/retention placeholders; review provider terms, public notices, proprietary/third-party terms and incident-response ownership. |
| Distribution | Rebuild/sign/version artifacts only for an approved release; published npm and production extension ZIPs are unchanged by this branch. |

Decision remains **NO GO for a claim of fully verified public readiness**. Local test passes support controlled staging work only. Owner must approve Phase 3 and any subsequent production/database/publication action separately.
