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
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 3127",
    url: baseURL,
    reuseExistingServer: false,
    env: { CENTAUR_DATA_MODE: "fixture", CENTAUR_API_KEY: "", STEELMAN_PUBLIC_ORIGIN: baseURL, NEXT_TELEMETRY_DISABLED: "1" },
  },
});
