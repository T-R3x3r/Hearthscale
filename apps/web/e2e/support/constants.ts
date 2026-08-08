// `app.localhost` exercises the same host-based, prefix-free routes as
// app.hearthscale.com while still resolving to the local Vite server.
export const E2E_WEB_URL = 'http://app.localhost:5173';
// The operator console is its own host in production. Same Vite server, same
// signed cookie — production scopes it to the apex so it reaches every
// subdomain, and the fixture installs it on both origins for the same reason.
export const E2E_ADMIN_URL = 'http://admin.localhost:5173';
// Overridable because 3001 is a common default: another project holding it
// would otherwise make the whole suite unrunnable locally. Pair it with
// VITE_API_PROXY so the dev server proxies to the same place.
export const E2E_API_PORT = process.env.E2E_API_PORT ?? '3001';
export const E2E_API_URL = `http://127.0.0.1:${E2E_API_PORT}`;
export const E2E_BROKER_URL = 'http://127.0.0.1:18080';
// Cookies are scoped by host rather than port. Keeping the browser relay on
// app.localhost mirrors production's shared-domain cookie while the API and
// fake device can continue using the broker's loopback URL.
export const E2E_BROKER_WS_URL = 'ws://app.localhost:18080';

export const E2E_DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5433/hearthscale';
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

export const E2E_NO_DEVICE_USER = {
  id: 'playwright-no-device-user',
  name: 'Playwright No Device User',
  email: 'playwright-no-device@hearthscale.test',
} as const;

export const E2E_NO_DEVICE_SESSION = {
  id: 'playwright-no-device-session',
  token: 'playwright-no-device-session-token',
} as const;

export const E2E_OFFLINE_USER = {
  id: 'playwright-offline-user',
  name: 'Playwright Offline User',
  email: 'playwright-offline@hearthscale.test',
} as const;

export const E2E_OFFLINE_SESSION = {
  id: 'playwright-offline-session',
  token: 'playwright-offline-session-token',
} as const;

export const E2E_OFFLINE_DEVICE = {
  id: '00000000-0000-4000-8000-000000000002',
  token: 'tok_playwright_offline_device_token',
  name: 'Offline Playwright Mac',
} as const;

export const E2E_DEVICE = {
  id: '00000000-0000-4000-8000-000000000001',
  token: 'tok_playwright_fake_device_token',
  name: 'Playwright Mac mini',
  modelId: 'qwen3-8b-q4_k_m',
  modelName: 'Qwen3 8B',
} as const;

/**
 * Included in a prompt to make `fake-device` run its scripted tool sequence.
 * Must match `TOOL_PROMPT` in `packages/fake-device/src/responder.ts`; the
 * fixture cannot import from the suite that drives it.
 */
export const E2E_TOOL_PROMPT = 'use your tools';

export const E2E_DEVICE_REPLY =
  'This answer streamed from the fake device through the real Hearthscale broker and into the browser.';
export const E2E_RENAMED_DEVICE_NAME = 'Renamed Playwright Mac mini';
