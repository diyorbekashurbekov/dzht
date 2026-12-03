import path from "node:path";
import os from "node:os";
import { defineConfig, devices } from "@playwright/test";

const base = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), ".local"), "dzht-platforma");
export const E2E_DB = "postgres://postgres:postgres@localhost:54329/dzht_e2e";
const PORT = 3100;

// Алдымен бөлек терезеде: npm run local:services, сосын npm run build
export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, locale: "kk-KZ", actionTimeout: 15_000, trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: {
    command: `npx next start --port ${PORT}`,
    url: `http://localhost:${PORT}/kiru`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      APP_URL: `http://localhost:${PORT}`,
      ADMIN_EMAIL: "samandarashirbekov@gmail.com",
      GOOGLE_CLIENT_ID: "local-client",
      GOOGLE_CLIENT_SECRET: "local-secret",
      MOCK_GOOGLE_ISSUER: "http://localhost:4100",
      DATABASE_URL: E2E_DB,
      STORAGE_DRIVER: process.env.E2E_STORAGE ?? "local",
      LOCAL_STORAGE_DIR: path.join(base, "e2e-media"),
      S3_ENDPOINT: process.env.S3_ENDPOINT ?? "",
      S3_REGION: "us-east-1",
      S3_BUCKET: "dzht",
      S3_ACCESS_KEY_ID: "test",
      S3_SECRET_ACCESS_KEY: "test",
    },
  },
  projects: [
    { name: "teacher", testMatch: /teacher\.spec\.ts/, use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 } } },
    // Safari қозғалтқышы (WebKit). Видео файлын сынақ өзі береді: student.spec.ts ішіндегі түсіндірмені қараңыз.
    { name: "iphone", testMatch: /student\.spec\.ts/, dependencies: ["teacher"], use: { ...devices["iPhone 14"], bypassCSP: true } },
    // iPhone экраны мен толық экран тәсілі, бірақ видео шын қорғалған жолмен жүреді.
    { name: "iphone-chromium", testMatch: /student\.spec\.ts/, dependencies: ["teacher"], use: { ...devices["iPhone 14"], browserName: "chromium" } },
    { name: "android", testMatch: /student\.spec\.ts/, dependencies: ["teacher"], use: { ...devices["Pixel 7"] } },
    { name: "desktop", testMatch: /student\.spec\.ts/, dependencies: ["teacher"], use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 } } },
    { name: "replace", testMatch: /replace\.spec\.ts/, dependencies: ["iphone", "iphone-chromium", "android", "desktop"], use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 } } },
  ],
});
