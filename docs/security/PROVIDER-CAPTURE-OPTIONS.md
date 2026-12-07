# Provider capture options — owner decision memo, DRAFT

Phase 2 changes consent only; no provider-capture redesign is authorized. User opt-in is not provider permission. Confirm applicable account/region terms and legal advice before broader distribution. No circumvention of authentication, rate limits or protections is proposed.

| Option | Benefit | Tradeoff / permission issue |
|---|---|---|
| Provider export → explicit import | User can inspect a chosen export; avoids unattended page extraction. | Manual steps and delayed updates; export rights/content permissions and handling still need review. |
| User-triggered visible-page capture | Clear per-action user intent; less unattended collection. | Still programmatic extraction; clicking a button does not resolve provider contractual restrictions. DOM stability remains a risk. |
| Official API integration | Defined API authentication, scopes and supported contracts. | API histories may differ from consumer chat histories; quotas/costs and user credentials need explicit approval. No paid service is selected here. |
| Seek written provider permission | Can clarify permitted consumer-history synchronization and distribution. | Provider may decline, impose conditions or offer no such integration. Do not imply permission while waiting. |

Recommended decision process: retain existing feature scope pending owner review, obtain provider-specific advice/permission, then choose a supported workflow with clear consent, project scope and deletion controls. This memo is not legal clearance or a claim that export/import or an API is available for every provider.

Official references reviewed in Phase 1: [OpenAI individual-service terms](https://openai.com/policies/row-terms-of-use/), [Anthropic consumer terms](https://www.anthropic.com/legal/consumer-terms), [Google user-data policy](https://developers.google.com/terms/api-services-user-data-policy), [Chrome user-data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), [Mozilla policies](https://extensionworkshop.com/documentation/publish/add-on-policies/). Recheck the actually applicable terms before release.
