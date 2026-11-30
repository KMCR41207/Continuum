import { createHash, randomUUID } from "node:crypto";

const script = `local t=redis.call('TIME'); local now=t[1]*1000+math.floor(t[2]/1000); redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-60000); if redis.call('ZCARD',KEYS[1])>=tonumber(ARGV[1]) then return 1 end; redis.call('ZADD',KEYS[1],now,ARGV[2]); redis.call('PEXPIRE',KEYS[1],60000); return 0`;

// One atomic sliding window shared by every API replica. Never store raw tokens.
export async function sharedRateLimited(
  env: NodeJS.ProcessEnv,
  identifier: string,
  route: string,
  limit: number,
) {
  const key = `continuum:limit:${route}:${createHash("sha256").update(identifier).digest("hex")}`;
  const response = await fetch(env.RATE_LIMIT_REDIS_URL!, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RATE_LIMIT_REDIS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([
      "EVAL",
      script,
      "1",
      key,
      String(limit),
      randomUUID(),
    ]),
    signal: AbortSignal.timeout(2000),
  });
  if (!response.ok) throw new Error("Rate limit store unavailable");
  const data = (await response.json()) as { result?: number; error?: string };
  if (data.error || (data.result !== 0 && data.result !== 1))
    throw new Error("Rate limit store unavailable");
  return data.result === 1;
}
