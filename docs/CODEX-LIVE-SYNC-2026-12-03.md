# Real Codex synchronization — 3 December 2026

The owner's device-code login completed. `codex login status` outside the restricted execution sandbox reports **Logged in using ChatGPT**. The sandboxed check could not see the saved login/configuration and misleadingly reported not logged in/no MCP servers; those sandboxed results are superseded. No credentials were printed or copied.

## Real runtime defects and resolution

The first CLI invocation selected the npm launcher and failed to parse an unrelated `cua_repl` MCP transport. The actual installed executable is Codex CLI 0.171.0-alpha.13.2. A bounded test invocation used this exact executable with `--ignore-user-config` and only the already configured Continuum MCP command/args/environment supplied as invocation overrides. User/project execpolicy rules were not ignored, persisted configuration was not edited, and no sandbox-bypass flags were used.

The Continuum entry points to a loopback API. That API was not running: its health request was unreachable and the scoped synchronization request failed at transport level. Started the **existing** source API using its existing .env.server on the configured port, explicitly bound to `127.0.0.1`. Health then returned 200 and the scoped project read returned revision 2. This was a controlled local process, not a deployment or application code change. Its output remains in ignored artifacts; no provider jobs or paid infrastructure were started.

The initial read-only test profile retrieved state but refused the mutating MCP call because exec's approval policy was never. The bounded test was rerun using Codex's documented `--approve-for-me` automatic-review mode. This allowed the explicitly authorized MCP writes through normal approval review. No security setting was weakened. All attempts preserved the original session and retry identifiers.

An automatic review rejected an endpoint-printing diagnostic because endpoint values might contain credentials. A safer diagnostic printing only loopback/hosted category, credential-presence boolean, status codes and revision was accepted. The rejected diagnostic was not executed; no endpoint credentials were exposed.

## Actual authenticated Codex session result

Executed an actual `codex exec` session through the installed CLI and the user's authenticated ChatGPT account. It used Continuum MCP calls, not direct database seeding or a mocked SDK response, and did not edit application files.

- Project: `aa5f952c-7656-4818-9dd5-e0835ec779f7`.
- `get_project_state` retrieved revision **2**.
- `start_session` persisted active session `210b1c39-6e59-4e5d-bd14-1150cb8f871d`.
- `publish_progress` persisted record `18de488b-fbfe-43a9-ae85-6aa06db7cadb` at revision **3**, conflict false, duplicate false.
- Retry key: `165626fd-ce49-42aa-8a3c-e2390bb7d103`.
- Summary: `Codex CLI roundtrip checkpoint 2026-12-03 A.`
- `get_project_updates` after revision 2 returned the same record at revision 3. Codex verified its session ID, retry key, summary and pending entry.
- Session process exited 0. Tool-event evidence and final response remain in ignored `artifacts/codex-roundtrip-a2.jsonl` and `artifacts/codex-roundtrip-a2.txt`.

This establishes the **Codex CLI → controlled local API → hosted Continuum database → Codex CLI** path. It does not establish Cursor, automatic lifecycle hooks or a complete two-IDE round trip. The prompt explicitly requested context retrieval; it is not evidence of automatic context injection.

## Remaining Cursor step

Cursor 3.9.16 is installed and its Continuum MCP configuration exists. Launching its returned `Anysphere.Cursor` app timed out awaiting computer-control approval. The owner was asked to open Cursor and allow control. No attempt was made to bypass that approval through another launch mechanism.

After Cursor is available, it must retrieve the existing revision 3 checkpoint itself, publish a distinct reply through its own session, and then a fresh Codex session must retrieve the Cursor reply. Do not manually feed the checkpoint text as evidence of retrieval. The Codex session remains active for this pending exchange. Automatic hooks/context retrieval, live offline recovery, project/account isolation and public onboarding remain unverified.

No npm checks, distribution rebuild, package publication, application deployment or push occurred. The controlled API process remains running on loopback for the pending Cursor verification. Native independent PostgreSQL contention tests remain unverified; the owner backup waiver remains accepted.
