import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "tests/runtime-browser",
  globalSetup: "./tests/runtime-browser/previewSetup.ts",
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
});
