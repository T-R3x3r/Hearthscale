import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';
import {
  E2E_API_PORT,
  E2E_API_URL,
  E2E_AUTH_SECRET,
  E2E_BROKER_URL,
  E2E_BROKER_WS_URL,
  E2E_DATABASE_URL,
  E2E_WEB_URL,
} from './e2e/support/constants.ts';

const E2E_CLIENT_DMG_PATH = fileURLToPath(
  new URL('../api/test/fixtures/hearth-client.fixture', import.meta.url),
);
const E2E_CLIENT_WINDOWS_EXE_PATH = fileURLToPath(
  new URL('../api/test/fixtures/hearth-client-windows.fixture', import.meta.url),
);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  outputDir: '../../test-results/web',
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: E2E_WEB_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command:
        'pnpm --filter @hearthscale/api exec node --env-file-if-exists=../../.env --import tsx src/server.ts',
      url: `${E2E_API_URL}/api/health`,
      timeout: 60_000,
      reuseExistingServer: false,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: E2E_API_PORT,
        DATABASE_URL: E2E_DATABASE_URL,
        INTERNAL_API_SECRET: 'e2e-internal-api-secret',
        BROKER_URL: E2E_BROKER_URL,
        PUBLIC_BROKER_URL: E2E_BROKER_WS_URL,
        PUBLIC_URL: E2E_WEB_URL,
        BETTER_AUTH_SECRET: E2E_AUTH_SECRET,
        GOOGLE_CLIENT_ID: 'e2e.apps.googleusercontent.com',
        GOOGLE_CLIENT_SECRET: 'e2e-google-client-secret',
        CLIENT_DMG_PATH: E2E_CLIENT_DMG_PATH,
        CLIENT_WINDOWS_EXE_PATH: E2E_CLIENT_WINDOWS_EXE_PATH,
      },
    },
    {
      command: 'pnpm --filter @hearthscale/broker exec node dist/main.js',
      url: `${E2E_BROKER_URL}/healthz`,
      timeout: 60_000,
      reuseExistingServer: false,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        HOST: '127.0.0.1',
        PORT: '18080',
        LOG_LEVEL: 'warn',
        DATABASE_URL: E2E_DATABASE_URL,
        INTERNAL_API_SECRET: 'e2e-internal-api-secret',
        BETTER_AUTH_SECRET: E2E_AUTH_SECRET,
        ALLOWED_ORIGINS: E2E_WEB_URL,
        REQUEST_TIMEOUT_MS: '10000',
        SESSION_RECHECK_INTERVAL_MS: '250',
      },
    },
    {
      command: 'pnpm --filter @hearthscale/web exec vite --host 127.0.0.1',
      // Readiness is probed from Node, whose resolver — unlike the browser's —
      // does not treat `*.localhost` as loopback on Windows. The tests still
      // browse via E2E_WEB_URL; only this health check dials the IP.
      url: 'http://127.0.0.1:5173',
      timeout: 60_000,
      reuseExistingServer: false,
    },
  ],
});
