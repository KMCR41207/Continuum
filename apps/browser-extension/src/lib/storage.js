import build from "./build-config.js";

export const api = globalThis.browser || globalThis.chrome;

export const defaults = {
  // Auth — the scoped capture token (ctm_…) authorizes every request.
  token: "",
  // Timestamp when the token was last saved (ISO string). Used to warn after 30 days.
  tokenSavedAt: "",
  // Supabase project URL (direct, no local server) when the build provides one;
  // otherwise the local Continuum API.
  endpoint: build.supabaseUrl || "http://127.0.0.1:3101",
  // Publishable/anon key for direct mode. Public by design; never a secret key.
  supabaseKey: build.supabaseKey || "",
  appUrl: build.appUrl || "http://127.0.0.1:5173",
  // Capture settings
  consent: false,
  consentRevision: 0,
  chatgpt: false,
  claude: false,
  paused: false,
  auto: false,
  // Record references (name + URL) to files and images in captured messages
  captureFiles: false,
  // Project
  project: "",
  projectName: "",
  // State
  queue: [],
  history: [],
  sent: [],
  lastSent: {},
};

export async function settings() {
  const config = { ...defaults, ...await api.storage.local.get(null) };
  const now = Date.now();
  const migrated = config.queue.map(item=>({...item,queuedAt:Number.isFinite(item.queuedAt) ? item.queuedAt : now}));
  const queue = migrated.filter(item=>item.queuedAt > now-7*86400000);
  if (queue.length !== config.queue.length) {
    config.queueNotice = `${config.queue.length-queue.length} offline capture(s) expired after 7 days. Saved conversations and memories were not deleted.`;
  }
  if (queue.length !== config.queue.length || config.queue.some(item=>!Number.isFinite(item.queuedAt))) {
    config.queue = queue;
    await api.storage.local.set({queue,...(config.queueNotice ? {queueNotice:config.queueNotice} : {})});
  }
  // Older versions prechecked consent. Require a new affirmative selection.
  if (config.consentRevision !== 1) config.consent = false;
  return config;
}

export async function save(value) {
  return api.storage.local.set(value);
}
