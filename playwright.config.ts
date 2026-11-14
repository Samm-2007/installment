import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/ui",
  timeout: 60000,
  workers: 1,
  reporter: "list",
  outputDir: "artifacts/test-results",
  use: {
    baseURL: process.env.TEST_URL ?? "http://localhost:8080",
    viewport: { width: 1440, height: 1000 },
    locale: "fa-IR",
    timezoneId: "Asia/Tehran",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    launchOptions: process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : {},
  },
});
