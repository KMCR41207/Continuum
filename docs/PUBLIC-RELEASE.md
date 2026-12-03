# Continuum runtime 0.3.0 — release candidate

> Owner decision superseding the earlier backup gate: the owner accepts proceeding without a recoverable backup; do not treat it as a recurring blocker. Native PostgreSQL concurrency remains unverified without further installation attempts. Revised guarded SQL passed 15 local groups and awaits its own explicit execution approval. [Exact candidate, hash and risks](ROLLOUT-OWNER-DECISION-2026-12-03.md).

> Latest rollout follow-up, 3 December: hosted read-only effective-permission preflight completed; backup/restore and native concurrency remain blocked. Portable PostgreSQL 17.11 was downloaded, but Windows Application Control blocked pg_dump and pgvector is unavailable. ZIP routing is fixed locally (7 assertions, 2 archives checked); npm identity remains ENEEDAUTH. No hosted upgrade, push, publication or deployment. See [actual results and owner actions](RELEASE-ROLLOUT-FOLLOWUP-2026-12-03.md).

Release gate: **not ready for publication or deployment**. See [3 December validation](RELEASE-VALIDATION-2026-12-03.md) for current hosted-schema gaps, inspected artifact hash, actual command results and required owner actions. This validation did not rebuild the existing artifact.

Not published. Owner approval, npm scope ownership and a license decision are required before publishing `@manicharan.reddy/continuum`. Do not present the npm install command as available until publication succeeds.

After approval/publication:
```
npm install -g @manicharan.reddy/continuum@0.3.0
continuum configure-storage --url <YOUR_SUPABASE_URL> --key <YOUR_PUBLISHABLE_KEY>
continuum login
continuum sync bind <YOUR_PROJECT_UUID>
continuum mcp on --agents codex,cursor,claude
continuum setup-ide --approve --hooks codex,cursor
continuum diagnose
continuum sync start --agent codex
continuum sync publish report.json --agent codex
```

Use the project URL/public key from your selected personal database; never use a service-role key. Changing the saved storage destination clears the old CLI login/device registration and requires a scoped token from the new database. Explicit environment endpoint overrides still take precedence: remove stale CONTINUUM_API_URL when using personal storage. No fallback occurs on authentication or database errors. Central hosted users can omit configure-storage and use a central scoped token. No separate backend is required for synchronous project progress operations. Migration 021 must already exist in the chosen database.

MCP changes use the existing CLI configuration merger and preserve unrelated entries. `setup-ide` changes project instructions/hooks only with `--approve`; MCP configuration requires the separate explicit `mcp on` command. Claude Code must be installed. Kiro uses the full runtime entry `continuum mcp serve` through its MCP settings; automatic Kiro MCP configuration remains unsupported. Its steering instructions are generated; legacy hooks are not guessed. Restart/trust integrations in each IDE. No claim of universal automatic publication is made.

Update: `npm install -g @manicharan.reddy/continuum@latest`, then rerun `continuum mcp on --agents codex,cursor,claude` to refresh absolute runtime locations. Remove project adapters with `continuum setup-ide --approve --remove --hooks codex,cursor`, remove MCP entries with `continuum mcp off --agents codex,cursor,claude`, log out using `continuum logout`, then `npm uninstall -g @manicharan.reddy/continuum`. Private pending queues are retained for recovery; inspect them before deleting private state.

## Owner release procedure

1. Run regression tests and `node scripts/build-runtime.mjs` from the repository root. This emits an allowlisted JavaScript-only runtime into `artifacts/npm-runtime` with three runtime dependencies; no React, database service credentials, application backend or source checkout is shipped.
2. Run `npm pack` there. Inspect `npm pack --dry-run --json` and install the tarball into an empty prefix using `npm install --prefix <empty-directory> <tarball>`. Verify CLI help, private login, direct destination routing and MCP startup. Test a disposable non-developer account against a reconciled database; SDK fixture tests do not substitute for that live onboarding test.
3. Confirm migrations 001–021 and downloaded schema agree. The application generates its schema from current migration files. Reconcile existing projects before upgrades; never replay the fresh bundle over existing data.
4. Build extension 0.2.5, zip each browser directory, and stage public versioned downloads. Chrome/Edge: extract ZIP, enable Developer mode, Load unpacked. Firefox: unsigned packages support temporary developer loading only and disappear on restart; permanent installation requires Mozilla signing and approval. Browser store publication is separate.
5. Obtain explicit owner approval and license/scope confirmation, then `npm publish --access public` from the staged runtime directory. Never publish from the private application root. No publish/install scripts execute on consumer installation.

Node >=22.16 is required. JavaScript output and shared scripts are portable in design; actual macOS/Linux installation and interactive IDE lifecycle testing remain release gates. Production schema, npm publication and a real new-account onboarding flow have not been verified in this release preparation.
