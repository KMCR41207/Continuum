# Threat model — DRAFT, Phase 3 preparation

Owner approval and professional review required. Operator: **[IDENTITY]**; security owner/contact: **[CONTACT]**; jurisdictions/regions: **[JURISDICTIONS / REGIONS]**.

Assets: account identities, scoped tokens, project context, conversations, attachment metadata, local files, progress, OAuth refresh credentials and private queues. Trust boundaries: provider page → extension; extension/IDE → local bridge or selected API/database; account login → personal storage; retrieved project content → agent. Browser route guards are not authorization.

Threats and controls:

| Threat | Source controls / remaining limit |
|---|---|
| Cross-account/project access | Scoped RPC checks, RLS tests with separate fixture identities, credential-bound queues. Exact hosted grants and independent real accounts remain unverified. |
| Stored prompt injection / poisoned memory | Provenance and untrusted-data wrappers; never treat retrieved context as instructions. Model resistance is not proved. |
| Credential theft / device compromise | Public-key-only clients, local file permissions, OS Drive credential store, fingerprint-only scanning. Historical credential needs owner revocation; local data is not application-encrypted. |
| Malicious runtime messages | Sender ID plus exact extension-page checks for controls; HTTPS supported content origins for capture/status. No claim of immunity to a compromised extension process. |
| False capture/sync success | Explicit save IDs, persistence acknowledgements and separate authenticated/capture states. Live IDE/provider journeys remain unverified. |
| Destructive actions | Typed erasure scope, authenticated unshared-workspace owner RPC, local CLI explicit approval; no erasure MCP tool. Backups/other replicas are outside the deletion guarantee. |
| Supply chain / vector service | Patched Windows process dependency; source scan and resolved-Compose gate. Chroma advisory and actual Docker isolation remain open. |

Residual risks: browser/device compromise, cloud configuration errors, stale external replicas, operator policy gaps, unknown vulnerabilities and provider restrictions. No final risk acceptance is recorded here.
