# Deployment verification — 30 November 2026

- Frontend: https://continuum-omega-gold.vercel.app (Vercel project `continuum`).
- Backend: https://continuum-api-zr3h.onrender.com (Render `continuum-api`, free plan, My Workspace).
- Published source: `934153e`, GitHub main.
- Vercel production deployment `dpl_BfxAiyHKGYFXJuhWAH5Tguoz9NES`: READY.
- Render deployment `dep-dc6rn4pl0fss73eqs69g`: live.
- Homepage and `/app/tools`: HTTP 200.
- Backend `/health`: HTTP 200, configured true.
- `/api/config` with the frontend Origin: HTTP 200 and matching Access-Control-Allow-Origin.
- Frontend contains only public Supabase settings and VITE_API_URL. Administrative database credentials are configured only on Render.

The existing test suite passed 149 tests; focused API and Redis tests passed 21 tests. TypeScript and production build passed. Redis tests use a controlled HTTP stub, not a live Redis service or load benchmark.

This free deployment uses one API process and its bounded local rate limiter. Shared Redis and cluster operation are available but not enabled. A hosted background worker, remote MCP endpoint, OAuth callback configuration for the new frontend domain, and signed-in browser acceptance testing remain separate follow-up work. Existing local services and other Render applications were left unchanged. The service is in My Workspace; assignment to a Render project environment was not available through the connector.
