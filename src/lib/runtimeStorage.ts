export type RuntimePair = {
  token: string;
  project_id: string;
  provider: "local" | "drive";
  endpoint: string;
  permissions?: {
    retrieval?: boolean;
    writing?: boolean;
    capture?: boolean;
    review?: boolean;
    backup?: boolean;
    erase?: boolean;
    clearQueue?: boolean;
  };
};
export function runtimeEndpoint(value: string) {
  const url = new URL(value);
  if (
    url.protocol !== "http:" ||
    url.hostname !== "127.0.0.1" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw Error(
      "Use an exact loopback runtime address such as http://127.0.0.1:3102",
    );
  return url.origin;
}
const key = "continuum-runtime-pair-v1";
export function readRuntimePair(): RuntimePair | null {
  try {
    const pair = JSON.parse(
      sessionStorage.getItem(key) ||
        localStorage.getItem(key) ||
        sessionStorage.getItem("continuum-local-pair") ||
        "null",
    );
    if (
      !pair ||
      !/^ctm_[a-f0-9]{64}$/.test(pair.token) ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(pair.project_id)
    )
      return null;
    return {
      ...pair,
      provider: pair.provider === "drive" ? "drive" : "local",
      endpoint: runtimeEndpoint(pair.endpoint || "http://127.0.0.1:3102"),
    };
  } catch {
    return null;
  }
}
export function rememberRuntimePair(pair: RuntimePair, remember: boolean) {
  sessionStorage.removeItem(key);
  sessionStorage.removeItem("continuum-local-pair");
  localStorage.removeItem(key);
  (remember ? localStorage : sessionStorage).setItem(key, JSON.stringify(pair));
}
export function forgetRuntimePair() {
  sessionStorage.removeItem(key);
  sessionStorage.removeItem("continuum-local-pair");
  localStorage.removeItem(key);
}
export async function runtimeRequest(
  pair: RuntimePair,
  operation: string,
  args: Record<string, unknown> = {},
) {
  if (!/^[a-z_]+$/.test(operation)) throw Error("Invalid runtime operation");
  const response = await fetch(
    `${runtimeEndpoint(pair.endpoint)}/api/v1/agent/${operation}`,
    {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${pair.token}`,
      },
      body: JSON.stringify({ ...args, project_id: pair.project_id }),
      signal: AbortSignal.timeout(15000),
    },
  );
  const data = await response.json();
  if (!response.ok || data?.error)
    throw Error(data.error || "Runtime request failed");
  return data;
}
