export const E2E_WEB_URL = 'http://127.0.0.1:5173';
export const E2E_API_URL = 'http://127.0.0.1:3001';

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
