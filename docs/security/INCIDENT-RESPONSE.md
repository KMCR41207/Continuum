# Incident response — DRAFT runbook

Incident owner **[NAME]**, monitored contact **[CONTACT]**, backup responder **[NAME]**, counsel **[CONTACT]**, applicable jurisdictions **[JURISDICTIONS]**. No operational SLA or final legal determination is approved.

1. Receive a sanitized report; record UTC time, affected component, credential fingerprint and scope. Do not collect raw tokens, unnecessary conversations or private dumps in public channels.
2. Preserve relevant access/revocation evidence securely outside Git. Restrict incident access and record who accessed evidence. Do not rewrite history or destroy logs.
3. Contain the affected credential/device/integration. Owner revokes and rotates credentials using provider consoles and host secret settings. Never print a replacement or commit it. Verify the old credential is rejected; review connection events for unauthorized use.
4. Identify impacted users/data, time range, jurisdictions and actual access. Security logs need their own documented retention and India-local handling where applicable; do not retain every conversation merely as a logging substitute.
5. Counsel/responder evaluates CERT-In and other notification duties and deadlines promptly; do not wait for a complete root-cause report where a shorter legal deadline applies. No blanket exemption is assumed.
6. Fix in an isolated environment with a regression reproduction; review rollout, migrations and recovery. Production changes require separate approval. Preserve stable service where safe.
7. Restore only from an authorized recoverable backup, validate tenant isolation and old-token denial, communicate verified facts and limitations, then document lessons and retention/deletion of incident evidence.

Open case F01: historical token fingerprint `d8d706368a62`; owner must identify/revoke the associated connection and review events. A privileged Supabase key previously disclosed in chat also requires owner rotation and host-secret updates. Neither action was performed by this branch.
