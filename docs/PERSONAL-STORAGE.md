# Personal Supabase storage

## Connect with Supabase

Select **Connect with Supabase**, sign in at Supabase and approve the organization containing your storage project. Select the project in Continuum. A valid saved personal session reconnects after identity, schema and table checks. Otherwise sign in to that project's database account. Manual entry is available under **Enter settings manually**.

### Operator setup

1. Register a [Supabase Management OAuth application](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration) with only Projects Read and Secrets Read. The second scope permits API key access. Continuum requests masked secrets and returns only a validated publishable or legacy anon key for the selected project.
2. Register the exact website callback ending in `/storage`, for example `https://continuum-v04-qa-staging.vercel.app/storage` for QA or `https://continuum.stackweb.net/storage` for production. Include the corresponding origin in the API's `APP_ORIGIN`.
3. Configure `SUPABASE_MANAGEMENT_CLIENT_ID` and `SUPABASE_MANAGEMENT_CLIENT_SECRET` privately on the Node API. Set the frontend's `VITE_API_URL` to that API origin. Keep the secret out of frontend builds.
4. Run the three authenticated POST actions on the same API process. Authorization state expires in ten minutes and project selection in five. Restarting the process requires reconnecting. The API discards the management refresh token and keeps access only in memory for selection.
5. On staging, verify approval, cancellation, different organizations, an existing personal session and fresh database login. Verify the dashboard reads the selected project after reload.

Build the frontend with `VITE_PERSONAL_STORAGE=true` to require a user-owned project before any workspace query. The central Supabase project remains the Continuum account identity provider. A separate password login in the user's Supabase project supplies that project's authenticated identity for its row-level security policies. Central tokens are never forwarded to arbitrary databases.

After signing into Continuum, the user downloads the schema from Storage setup and applies it to a new empty Supabase project. The schema contains numbered migrations 001–010 in order. Existing projects apply only missing migrations. The setup checks authenticated schema compatibility and required table access before storing the public URL/key locally. Service-role keys are rejected. The personal project must differ from the central account project. Settings and database sessions are namespaced to the central account and project in the browser; they are not synchronized across devices.

All workspace tables, RPCs, imports, source messages, memories, tool credentials and review queues use the selected client. The central billing/account API is disabled for personal-storage operations. The shared Render service cannot process personal-project jobs. Run the existing worker on the user's computer with that project's private server settings. A free Render web instance is not a substitute for an always-running worker.

Configure the extension for direct Supabase with the personal project's URL/public key and a capture token created in that project. Configure local MCP with the same personal URL/public key and a separate scoped retrieval token; unset CONTINUUM_API_URL to avoid the shared API path. Never enter a server/service-role key in extension or MCP settings. Chat links refer to conversations within the personal project; recipients need an explicitly authorized credential in the same project.

Existing centrally stored content is retained. This feature does not copy, delete, or reconcile it. Existing extensions/MCP credentials still point at their previous endpoints until the owner reconfigures them. Export and migration need a separately reviewed workflow before removing old records. Central sign-in and personal database sign-in are separate sessions; configure email delivery/confirmation in the user's own project before first use.

Verification includes invalid endpoint/key rejection, account-scoped session isolation, no central fallback, all SQL migrations on PostgreSQL/PGlite with authenticated/anonymous compatibility checks, and desktop/mobile browser fixture flows for successful connection and missing-schema denial. Browser fixtures demonstrate routing and UI behavior; a fresh real user-owned Supabase project and signed-in provider/extension/IDE acceptance run are still required for live external verification. No paid services are provisioned by this feature.
