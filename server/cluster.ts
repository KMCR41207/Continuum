import cluster from "node:cluster";
import { availableParallelism } from "node:os";
import { createApiServer } from "./api.ts";

const count = Number(
  process.env.API_WORKERS || Math.min(availableParallelism(), 4),
);
if (!Number.isInteger(count) || count < 1 || count > 64)
  throw new Error("API_WORKERS must be 1–64");
if (
  count > 1 &&
  (!process.env.RATE_LIMIT_REDIS_URL || !process.env.RATE_LIMIT_REDIS_TOKEN)
) {
  throw new Error("Multiple API workers require shared Redis rate limiting");
}
if (cluster.isPrimary) {
  let stopping = false;
  for (let i = 0; i < count; i++) cluster.fork();
  cluster.on("exit", () => {
    if (!stopping) setTimeout(() => cluster.fork(), 1000);
  });
  for (const signal of ["SIGTERM", "SIGINT"] as const)
    process.on(signal, () => {
      stopping = true;
      cluster.disconnect();
      setTimeout(() => process.exit(0), 30000).unref();
    });
} else {
  const server = createApiServer();
  server.listen(
    Number(process.env.API_PORT || 3101),
    process.env.API_BIND || "127.0.0.1",
  );
  process.on("disconnect", () => server.close(() => process.exit(0)));
}
