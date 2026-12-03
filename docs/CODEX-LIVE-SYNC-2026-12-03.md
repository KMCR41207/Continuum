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

## Actual Cursor and fresh Codex round trip

The owner opened Cursor and explicitly authorized visible computer control. In its existing project chat (now branded Grok Build), submitted a bounded MCP-only integration request. The prompt supplied the project UUID but did not supply the Codex checkpoint body or update ID. Cursor discovered the configured Continuum tools, fetched revision 3 and correctly reported the Codex checkpoint and its stored identifiers.

Cursor started session `7c4e1a92-3b68-4d15-a8f0-6e2d9c4b71a3` and published acknowledgement `4babc22a-19fb-4150-9f2e-cd8f2e32ee2f` at revision **4**, base revision **3**, retry key `f81b2c44-9d07-4e6a-b3c1-5a7e8d0f2649`. The response reported persisted true, duplicate false and conflict false. Its incremental read after revision 3 returned exactly that acknowledgement. The observed UI result is retained in ignored `artifacts/cursor-roundtrip-ui-2026-12-03.txt`.

A separate, fresh authenticated Codex CLI process then fetched state and updates after revision 3 using only Continuum MCP. Its prompt did not contain Cursor's acknowledgement body or identifiers. Both reads reported revision **4**; it returned the exact Cursor update ID, summary, session, retry key and base revision. Exit status was **0**. Evidence: ignored `artifacts/codex-fresh-read.jsonl`, `.txt` and `.stderr`. The primary connected MCP independently retrieved the identical revision 4 record.

This establishes **Codex CLI → Continuum → actual Cursor session → Continuum → fresh Codex CLI** with persisted incremental readback. Both clients use the same existing scoped connection, so this does not prove separate-user or independently scoped credential isolation. The exchange explicitly requested retrieval/publication; it does not prove automatic hooks or automatic context injection.

## Remaining verification

The earlier Cursor launch approval timeout is resolved by the owner opening the app and authorizing control. Existing MCP settings were preserved, and no extra plugin or model was installed.

Automatic hooks/context retrieval, live offline recovery, independent project/account isolation and public onboarding remain unverified. Both test sessions remain active; the recorded progress is append-only QA history. Native independent PostgreSQL contention tests remain unverified.

No npm checks, distribution rebuild, package publication, application deployment or push occurred. The controlled API process remains running on loopback for the pending Cursor verification. Native independent PostgreSQL contention tests remain unverified; the owner backup waiver remains accepted.
