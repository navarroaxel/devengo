import { defineConfig } from "@playwright/test";

const ci = !!process.env.CI;

export default defineConfig({
  testDir: "./e2e",
  reporter: ci ? [["list"], ["github"]] : "list",
  webServer: {
    // CI builds first and serves the production bundle; locally `next dev`
    // is faster to start and reuses a server that is already running.
    command: ci ? "npm run start" : "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !ci,
    timeout: 120_000,
  },
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure" },
});
