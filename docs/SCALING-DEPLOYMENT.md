# Scaling the Supabase deployment

Start with production static assets (`npm run build`) on your existing static host. Cache fingerprinted `/assets/*` for one year with `immutable`; serve `index.html` with revalidation. Enable your host's compression. Do not use the Vite development server for production.

## Shared rate limits and API processes

Set `RATE_LIMIT_REDIS_URL` to an HTTPS Redis REST endpoint and `RATE_LIMIT_REDIS_TOKEN` to its private access token. This is the Redis REST protocol (for example Upstash), not a redis:// socket URL. Enable persistence in the Redis service. Keep these values server-only. The limiter uses an atomic Redis script and server time, hashes identifiers, expires buckets after one minute, and returns 503 if the shared store is unavailable. Existing identity selection and 10/120/60 per-minute limits are preserved. Without these settings the existing single-process limiter is used.

Run `node --env-file-if-exists=.env.server server/cluster.ts` with `API_WORKERS=3`. The launcher refuses multiple workers without shared rate-limit settings, restarts exited workers, and drains connections on shutdown. Default process count is at most four. A process supervisor should restart the primary process. For multiple containers, use one API process per container with the same Redis endpoint instead.

Keep API replicas on private networking behind an HTTPS reverse proxy. Never expose server environment files. Do not cache authenticated responses or authorization decisions: revocation and scoped conversation reads must remain current.

## Workers and database

Run additional existing worker processes with distinct `WORKER_ID` values. The PostgreSQL claim/lease queue remains authoritative; a second queue system is unnecessary. Monitor failed jobs, queue age, and worker heartbeats before adding processes. Start with two workers and measure database and model-provider pressure.

The Supabase JavaScript clients use HTTP/PostgREST, not a direct PostgreSQL connection per request. PgBouncer client pool settings do not apply to this path. Configure Supabase database capacity and monitor PostgREST/database utilization in the project dashboard. Read replicas and paid upgrades require measured demand and operator configuration.

## Acceptance measurements

Measure single-process and clustered deployments using the same workload, hardware, and database. Record throughput, P50/P95 latency, 429/503 rates, CPU, memory, queue age, and database load. Use multiple independently authorized users: a single token is intentionally capped at 120 agent requests/minute. Exercise real permitted reads, uploads, and worker processing; `/health` alone is not a capacity benchmark. Confirm combined requests across replicas obey the same limit, then stop a worker and verify restart. No 500–1,000 requests/second or uptime target is claimed until measured on deployed infrastructure.
