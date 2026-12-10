import { defineConfig } from "@playwright/test";

// Smoke test against `next dev` on the DATABASE_URL in .env.local (the Neon dev branch).
// Demo guests it creates are deleted by the daily purge. AUTH_SECRET here is for the test server only.
export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  expect: { timeout: 30_000 }, // first visits compile pages in dev
  use: { baseURL: "http://localhost:3100", channel: "chrome" },
  webServer: {
    command: "npx next dev -p 3100",
    url: "http://localhost:3100/signin",
    reuseExistingServer: false,
    timeout: 120_000,
    env: { AUTH_SECRET: "e2e-only-secret-not-for-production", AUTH_TRUST_HOST: "true" },
  },
});
