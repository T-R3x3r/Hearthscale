import { test as base, type BrowserContext } from '@playwright/test';
import { makeSignature } from 'better-auth/crypto';
import { E2E_AUTH_SECRET, E2E_SESSION, E2E_WEB_URL } from './constants.ts';

interface AuthenticatedFixtures {
  authenticatedSession: void;
}

/**
 * Add a real Better Auth cookie to this browser context.
 *
 * The cookie contains the seeded session token and the same HMAC Better Auth
 * emits in production. Requests still go through the normal app/API boundary.
 */
export const test = base.extend<AuthenticatedFixtures>({
  authenticatedSession: [
    async ({ context }, use) => {
      await addAuthenticatedSession(context, E2E_SESSION.token);
      await use();
    },
    { auto: true },
  ],
});

export async function addAuthenticatedSession(
  context: BrowserContext,
  token: string,
): Promise<void> {
  const signature = await makeSignature(token, E2E_AUTH_SECRET);
  await context.addCookies([
    {
      name: 'better-auth.session_token',
      value: `${token}.${signature}`,
      url: E2E_WEB_URL,
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
      expires: Math.floor(Date.now() / 1000) + 3600,
    },
  ]);
}

export { expect } from '@playwright/test';
