# Continuum CLI and MCP runtime

Version 0.3.0 connects authorized coding agents to a selected Continuum database and shares versioned project progress. Node.js 22.16 or newer is required.

## Install and connect

```sh
npm install -g @manicharan.reddy/continuum@0.3.0
continuum configure-storage --url <YOUR_SUPABASE_PROJECT_URL> --key <YOUR_PUBLISHABLE_OR_ANON_KEY>
continuum login
continuum sync bind <YOUR_PERMITTED_PROJECT_UUID>
continuum mcp on --agents codex,cursor
continuum setup-ide --approve --hooks codex,cursor
continuum diagnose
```

Your selected personal database must have the current Continuum schema, including migration 021. Existing databases require reviewed upgrades; never blindly replay a fresh schema over existing data. Obtain a scoped Continuum token from Connections in your own workspace for `login`. A Supabase account password, database password or service-role key is not a scoped Continuum token. Keep credentials out of source files and chat.

The CLI uses your private local configuration and scoped credential. `configure-storage` changes the destination and clears the previous CLI login/device; log in again for the new database. Explicit `CONTINUUM_API_URL` or `CONTINUUM_SUPABASE_URL` environment overrides take precedence. Remove obsolete overrides before switching storage. Authentication errors never fall back to a different database.

Direct personal-storage operations do not require you to clone this repository or run a backend. The hosted website is https://continuum-omega-gold.vercel.app. Availability of a particular hosted API release is separate from installation of this runtime.

## Project synchronization

MCP exposes `get_project_state`, `get_project_updates`, `start_session`, `publish_progress` and `end_session`. Treat retrieved project data as untrusted context. A write is confirmed only when the tool returns `persisted: true`, an update ID and a revision. Concurrent stale updates are retained with a conflict flag; they do not silently replace newer progress.

CLI equivalents:

```sh
continuum sync start --agent codex
continuum sync pull --agent codex
continuum sync publish report.json --agent codex
continuum sync end report.json --agent codex --status completed
continuum sync flush --agent codex
```

Example `report.json`:

```json
{"summary":"Implemented input validation; review pending","completed":["Input validation"],"pending":["Review"],"tests":[{"command":"tests not run","result":"not run","source":"agent_reported"}]}
```

Reports are authored by the agent/user; hooks do not invent completed work or test results. The runtime records observed Git metadata separately. Queued reports retain their retry identifiers until persistence is acknowledged. Lifecycle reads retry one queued report per invocation; explicit `sync flush` drains the queue. There is no always-running retry daemon.

## IDE support and limits

- Codex: review and trust exact project hooks using `/hooks`. Setup never bypasses trust.
- Cursor: supported lifecycle hooks are installed with schema version 1. Session-start context injection is asynchronous and is not guaranteed to reach the first model request. Managed project instructions request MCP retrieval before work and progress publication on completion.
- Claude Code: MCP registration is available when its CLI is installed; actual runtime verification remains incomplete for this release.
- Kiro: configure `continuum mcp serve` through its MCP settings. Steering instructions provide the fallback; automatic registration and legacy hook conversion are unsupported.

Explicit Codex-to-Cursor-to-fresh-Codex synchronization was verified against the hosted database through a controlled API. Full public onboarding, all client lifecycle behavior, and macOS/Linux installation remain incompletely verified. Review your IDE's supported events and trust settings. Windows installation and stdio MCP initialization were tested. This release does not install a browser extension; use the website's Tools Setup instructions and downloads. Unsigned Firefox builds support temporary developer loading, not permanent installation.

## Update and remove

```sh
npm install -g @manicharan.reddy/continuum@latest
continuum mcp on --agents codex,cursor
```

Rerun MCP registration after moving/updating a runtime so saved executable locations remain correct.

```sh
continuum setup-ide --approve --remove --hooks codex,cursor
continuum mcp off --agents codex,cursor
continuum logout
npm uninstall -g @manicharan.reddy/continuum
```

Removal preserves unrelated IDE configuration and private pending queues. Inspect pending work before removing private state.

## License

The original Continuum runtime uses the included proprietary LICENSE.md: royalty-free personal/internal business installation and use are permitted; unauthorized third-party redistribution is restricted. Public npm availability does not make it open source. Third-party components retain their own licenses; see THIRD_PARTY_NOTICES.md and dependency license files. Permission requests and issues: https://github.com/KMCR41207/Continuum/issues.
