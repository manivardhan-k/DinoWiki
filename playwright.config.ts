import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.DINOWIKI_PLAYWRIGHT_URL || "http://127.0.0.1:4173";

const serverCommand = process.env.CI && process.env.DINOWIKI_LIVE_TEST === "1"
  ? "npm run start --"
  : "npm run dev -- --webpack";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    screenshot: "only-on-failure",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 960 },
      },
    },
  ],
  webServer: {
    command: `${serverCommand} --hostname 127.0.0.1 --port ${new URL(baseURL).port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    url: baseURL + "/taxa/tyrannosaurus-rex",
  },
});
