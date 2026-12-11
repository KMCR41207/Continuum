# Continuum runtime 0.3.0 — authorized npm release

The owner approved the proprietary license and npm publication on 4 December 2026. Website/API deployment and Git push remain separate. The changed artifact passed clean installation and all five packaged synchronization handler fixture checks. The owner completed npm login and publication 2FA. Version 0.3.0 is now publicly available as latest. Public tarball integrity, fresh registry installation and the registry-installed CLI/MCP checks passed. See [exact results, integrity and remaining limits](NPM-PUBLICATION-2026-12-04.md).

The package uses `SEE LICENSE IN LICENSE.md`. [Approved proprietary terms](../LICENSE.md) permit royalty-free personal/internal business installation and use while restricting unauthorized redistribution. Third-party licenses remain in force; [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) contains inspected runtime dependency license/notice texts. The standalone published package guide is [npm-README.md](npm-README.md).

After successful publication:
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

MCP changes use the existing CLI configuration merger and preserve unrelated entries. `setup-ide` changes project instructions/hooks only with `--approve`; MCP configuration requires the separate explicit `mcp on` command. Claude Code must be installed. Kiro uses the full runtime entry `continuum mcp serve` through its MCP settings; automatic Kiro MCP configuration remains unsupported. Its steering instructions are generated; legacy hooks are not guessed. Review/trust Codex hooks through `/hooks`; setup does not bypass trust. Cursor start hooks run asynchronously: successful context retrieval does not guarantee availability to the first model request. Managed project instructions request explicit MCP retrieval before work and authored progress publication at completion. Stop hooks only flush previously authored reports; they do not invent progress or force continuation.

Update: `npm install -g @manicharan.reddy/continuum@latest`, then rerun `continuum mcp on --agents codex,cursor,claude` to refresh absolute runtime locations. Remove project adapters with `continuum setup-ide --approve --remove --hooks codex,cursor`, remove MCP entries with `continuum mcp off --agents codex,cursor,claude`, log out using `continuum logout`, then `npm uninstall -g @manicharan.reddy/continuum`. Private pending queues are retained for recovery; inspect them before deleting private state.

## Owner release procedure

1. Run regression tests and `node scripts/build-runtime.mjs` from the repository root. This emits an allowlisted JavaScript-only runtime into `artifacts/npm-runtime` with three runtime dependencies; no React, database service credentials, application backend or source checkout is shipped.
2. Run `npm pack` there. Inspect `npm pack --dry-run --json` and install the tarball into an empty prefix using `npm install --prefix <empty-directory> <tarball>`. Verify CLI help, private login, direct destination routing and MCP startup. Test a disposable non-developer account against a reconciled database; SDK fixture tests do not substitute for that live onboarding test.
3. Confirm migrations 001–021 and downloaded schema agree. The application generates its schema from current migration files. Reconcile existing projects before upgrades; never replay the fresh bundle over existing data.
4. Build extension 0.2.5, zip each browser directory, and stage public versioned downloads. Chrome/Edge: extract ZIP, enable Developer mode, Load unpacked. Firefox: unsigned packages support temporary developer loading only and disappear on restart; permanent installation requires Mozilla signing and approval. Browser store publication is separate.
5. Owner approval and license confirmation were received on 4 December 2026; complete npm account verification, then `npm publish --access public` from the staged runtime directory. Never publish from the private application root. No publish/install scripts execute on consumer installation.

Node >=22.16 is required. JavaScript output and shared scripts are portable in design; actual macOS/Linux installation and interactive IDE lifecycle testing remain release gates. The guarded hosted upgrade and explicit Codex/Cursor exchange passed. npm publication and complete public signup/personal-storage onboarding remain pending; see the latest dated verification report.

## v0.4.0 review artifact

Run `node scripts/build-runtime.mjs --version 0.4.0` from the repository root. The versioned runtime goes to `artifacts/npm-runtime-0.4.0`. From that directory run `npm pack --json --ignore-scripts` to create the tarball for offline review. Host and registry release decisions remain separate.
