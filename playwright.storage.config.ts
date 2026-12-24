import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "tests/personal-storage-browser",
  workers: 1,
  timeout: 60_000,
  use: { baseURL: process.env.STORAGE_TEST_URL ?? "http://127.0.0.1:5176", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
    },
  ],
  webServer: process.env.STORAGE_TEST_EXTERNAL === "true" ? undefined : {
    command:
      "npm run build && npx vite preview --host 127.0.0.1 --port 5176 --strictPort",
    url: "http://127.0.0.1:5176",
    reuseExistingServer: false,
    env: {
      VITE_PERSONAL_STORAGE: "true",
      VITE_API_URL: "http://127.0.0.1:5176",
      VITE_SUPABASE_URL: "https://account-test.supabase.co",
      VITE_SUPABASE_ANON_KEY: "sb_publishable_account_test",
    },
  },
});
