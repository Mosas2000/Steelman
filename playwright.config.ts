import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3127";

export default defineConfig({
  testDir: "./qa",
  fullyParallel: true,
  workers: 2,
  reporter: "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "Desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "Mobile", use: { ...devices["Pixel 7"], defaultBrowserType: "chromium" } },
  ],
  webServer: [3127, 3128].map((port) => ({
    command: `npm run start -- --hostname 127.0.0.1 --port ${port}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    env: { CENTAUR_DATA_MODE: port === 3127 ? "fixture" : "live", CENTAUR_API_KEY: "", CENTAUR_PUBLIC_DATA_APPROVED: "false",
      CENTAUR_FEEDBACK_ENABLED: "false", STEELMAN_PUBLIC_ORIGIN: "", DATABASE_URL: "", NEXT_TELEMETRY_DISABLED: "1" },
  })),
});
