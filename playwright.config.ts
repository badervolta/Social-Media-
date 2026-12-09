import { defineConfig, devices } from '@playwright/test';

// Browser tests for Streamline. They load the real page against an in-memory copy of the database
// (tests/support/backend.ts), so nothing live is read or changed. Run: npm test
export default defineConfig({
  testDir: 'tests',
  timeout: 20_000,
  fullyParallel: true,
  reporter: [['list']],
  use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 }, timezoneId: 'America/Halifax', locale: 'en-CA' },
});
