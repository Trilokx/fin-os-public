import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end-tests draaien tegen de demo-stand (verzonnen gegevens, vaste
 * datum) en nooit tegen de echte administratie. Lokaal gebruiken we de
 * geïnstalleerde Chrome; in CI de door Playwright gedownloade Chromium.
 */
const poortServer = 8090;
const poortApp = 4173;
const vandaag = '2026-09-30';

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: `http://127.0.0.1:${poortApp}`,
    trace: 'retain-on-failure',
    locale: 'nl-NL',
    timezoneId: 'Europe/Amsterdam',
    ...(process.env.CI ? {} : { channel: 'chrome' }),
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: '**/indelen.spec.ts',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'telefoon',
      testIgnore: '**/indelen.spec.ts',
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
    {
      name: 'schrijven',
      testMatch: '**/indelen.spec.ts',
      dependencies: ['desktop', 'telefoon'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: [
    {
      command: 'npx tsx ../server/src/main.ts --fixture',
      url: `http://127.0.0.1:${poortServer}/api/gezond`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        PORT: String(poortServer),
        HOST: '127.0.0.1',
        FINOS_APP_ORIGIN: `http://127.0.0.1:${poortApp}`,
        FINOS_FIXTURE_VANDAAG: vandaag,
      },
    },
    {
      // Bouwt in een eigen map: `dist` is wat nginx serveert (onder /nieuw/) en mag een testrun nooit overschrijven.
      command: `npm run build -- --outDir dist-e2e && npx vite preview --outDir dist-e2e --host 127.0.0.1 --port ${poortApp} --strictPort`,
      url: `http://127.0.0.1:${poortApp}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: { FINOS_API: `http://127.0.0.1:${poortServer}` },
    },
  ],
});
