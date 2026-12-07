import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "tests/runtime-browser",
  workers: 1,
  timeout: 60000,
  use: {
    actionTimeout: 10000,
    baseURL: "http://127.0.0.1:5177",
    trace: "off",
    screenshot: "off",
    video: "off",
  },
  projects: [{ name: "desktop", use: devices["Desktop Chrome"] }],
  webServer: {
    command:
      "node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5177 --strictPort",
    url: "http://127.0.0.1:5177",
    reuseExistingServer: true,
    env: {
      VITE_BACKEND_MODE: "hosted",
      VITE_PERSONAL_STORAGE: "true",
      VITE_SUPABASE_URL: "https://account-test.supabase.co",
      VITE_SUPABASE_ANON_KEY: "sb_publishable_fixture",
    },
  },
});
