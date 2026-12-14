import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8799',
    viewport: { width: 390, height: 844 },
    locale: 'nl-NL',
    channel: process.env.E2E_CHANNEL ?? 'chrome',
  },
  webServer: process.env.E2E_BASE_URL ? undefined : {
    command: 'npm run build && node e2e/serve.mjs',
    url: 'http://localhost:8799/api/health',
    timeout: 120_000,
    reuseExistingServer: false,
  },
  reporter: [['list']],
});
