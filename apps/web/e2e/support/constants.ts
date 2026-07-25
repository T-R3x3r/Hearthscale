import { isLocalConnection } from '../../../../packages/db/src/index.ts';

export const E2E_WEB_URL = 'http://127.0.0.1:5173';
export const E2E_API_URL = 'http://127.0.0.1:3001';
export const E2E_BROKER_URL = 'http://127.0.0.1:18080';
export const E2E_BROKER_WS_URL = 'ws://127.0.0.1:18080';

export const E2E_DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5433/hearthscale';

// The e2e fixtures write a forged user and session, then delete them again.
// `global-setup.ts` is careful never to truncate — but production is an instance
// shared with another project (`docs/DATABASE-SETUP.md`), and a signed-in
// identity nobody created has no business appearing there. An inherited
// production DATABASE_URL fails here instead.
if (!isLocalConnection(E2E_DATABASE_URL)) {
  throw new Error(
    `refusing to run e2e fixtures against ${E2E_DATABASE_URL.replace(/\/\/[^@]*@/, '//***@')}: ` +
      'unset DATABASE_URL, or point it at the local docker-compose Postgres (127.0.0.1:5433).',
  );
}
export const E2E_AUTH_SECRET = 'e2e-better-auth-secret-0123456789abcdef';

export const E2E_USER = {
  id: 'playwright-user',
  name: 'Playwright User',
  email: 'playwright@hearthscale.test',
} as const;

export const E2E_SESSION = {
  id: 'playwright-session',
  token: 'playwright-session-token',
} as const;

export const E2E_DEVICE = {
  id: '00000000-0000-4000-8000-000000000001',
  token: 'tok_playwright_fake_device_token',
  name: 'Playwright Mac mini',
  modelId: 'qwen3-8b-q4_k_m',
  modelName: 'Qwen3 8B',
} as const;

export const E2E_DEVICE_REPLY =
  'This answer streamed from the fake device through the real Hearthscale broker and into the browser.';
export const E2E_RENAMED_DEVICE_NAME = 'Renamed Playwright Mac mini';
