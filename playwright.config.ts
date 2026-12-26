import { defineConfig } from "@playwright/test";

// CI=false or CI=0 means "not CI": some shells and tools export it that way.
const ci = !!process.env.CI && !["false", "0"].includes(process.env.CI);

export default defineConfig({
  testDir: "./e2e",
  // A hosted runner is several times slower than a laptop, and an assertion
  // that waits for a server-rendered page should not fail because of that.
  expect: { timeout: ci ? 15_000 : 5_000 },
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
