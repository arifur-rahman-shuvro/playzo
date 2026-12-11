import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  use: { baseURL: "http://localhost:8788" },
  webServer: {
    // The real Worker serving the real build. Run `pnpm build` first.
    command:
      "pnpm exec wrangler d1 migrations apply playzo --local && pnpm exec wrangler dev --port 8788" +
      // Throwaway values for local tests only.
      " --var APP_URL:http://localhost:8788 --var GITHUB_CLIENT_ID:test" +
      " --var GITHUB_CLIENT_SECRET:test --var BETTER_AUTH_SECRET:browser-test-only-secret-0123456789",
    cwd: "../api",
    url: "http://localhost:8788/en/",
    env: { CI: "true", WRANGLER_SEND_METRICS: "false" },
    timeout: 60_000,
  },
});
