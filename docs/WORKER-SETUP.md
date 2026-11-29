# Enable background processing

The worker is a separate process. Keep it running while queued imports need processing.

1. Open the private `.env.server` file in the project folder.
2. Fill in `SUPABASE_SERVICE_ROLE_KEY` with the Supabase server/service-role key for the same project as `SUPABASE_URL`. This is an administrative server credential. Do not paste it into chat, extension settings, a `VITE_` variable, or Git.
3. From the project folder, run `npm.cmd run worker` on Windows, or `npm run worker` elsewhere.
4. In Continuum, import a harmless test conversation with **Queue for background processing** checked.
5. Check **Processing jobs** for a succeeded job and **Conversations** for the imported messages. Worker health should show a recent healthy heartbeat.

To process one batch and exit, run `npm.cmd run worker -- --once`. A continuous worker polls every five seconds. Stop it with Ctrl+C.

Basic queued imports use the built-in extraction rules and need no AI API key. Optional AI extraction requires `EXTRACTION_URL`, `EXTRACTION_API_KEY`, `EXTRACTION_MODEL` and workspace opt-in. Embedding jobs need their separate embedding configuration and authorization. Do not enable those services until configured.

On 29 November 2026, the actual TypeScript worker was tested against the SQL queue in a local PGlite database. A queued import succeeded, persisted its result and recorded a healthy heartbeat. Nineteen product/service tests and TypeScript checking passed. The live Supabase worker remained blocked because its server/service-role key was absent; that live run is not claimed as verified.
