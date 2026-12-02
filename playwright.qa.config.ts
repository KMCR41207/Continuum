import { defineConfig, devices } from "@playwright/test";

// Separate fixture servers prevent a signed-in developer's server or .env from
// changing the meaning of an unconfigured, member, or personal-storage test.
const modes = [
  {
    name: "public",
    dir: "browser",
    port: 5177,
    env: {
      VITE_SUPABASE_URL: "",
      VITE_SUPABASE_ANON_KEY: "",
      VITE_PERSONAL_STORAGE: "false",
    },
  },
  {
    name: "member",
    dir: "connections-browser",
    port: 5178,
    env: {
      VITE_SUPABASE_URL: "https://continuum-test.supabase.co",
      VITE_SUPABASE_ANON_KEY: "browser-test-public-key",
      VITE_PERSONAL_STORAGE: "false",
    },
  },
  {
    name: "storage",
    dir: "personal-storage-browser",
    port: 5179,
    env: {
      VITE_SUPABASE_URL: "https://account-test.supabase.co",
      VITE_SUPABASE_ANON_KEY: "sb_publishable_account_test",
      VITE_PERSONAL_STORAGE: "true",
    },
  },
];

export default defineConfig({
  workers: 2,
  timeout: 60_000,
  use: { trace: "retain-on-failure" },
  projects: modes.flatMap((mode) => [
    {
      name: mode.name === "public" ? "desktop" : `${mode.name}-desktop`,
      testDir: `tests/${mode.dir}`,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: `http://127.0.0.1:${mode.port}`,
      },
    },
    {
      name: mode.name === "public" ? "mobile" : `${mode.name}-mobile`,
      testDir: `tests/${mode.dir}`,
      use: {
        ...devices["iPhone 13"],
        defaultBrowserType: "chromium" as const,
        baseURL: `http://127.0.0.1:${mode.port}`,
      },
    },
  ]),
  webServer:
    process.env.QA_EXTERNAL_SERVERS === "true"
      ? undefined
      : modes.map((mode) => ({
          command: `npx vite build --configLoader runner --outDir artifacts/qa-${mode.name} && npx vite preview --host 127.0.0.1 --port ${mode.port} --strictPort --outDir artifacts/qa-${mode.name}`,
          url: `http://127.0.0.1:${mode.port}`,
          reuseExistingServer: false,
          env: {
            ...mode.env,
            VITE_BACKEND_MODE: "",
            VITE_LOCAL_API_URL: "",
            VITE_API_URL: "",
            CONTINUUM_VITE_CACHE_DIR: `.vite-cache/qa-${mode.name}`,
          },
        })),
});
