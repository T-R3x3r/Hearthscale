import { test as base, type BrowserContext } from '@playwright/test';
import { makeSignature } from 'better-auth/crypto';
import { E2E_ADMIN_URL, E2E_AUTH_SECRET, E2E_SESSION, E2E_WEB_URL } from './constants.ts';

interface AuthenticatedFixtures {
  authenticatedSession: void;
}

/**
 * Add a real Better Auth cookie to this browser context, on both product
 * hosts.
 *
 * The cookie contains the seeded session token and the same HMAC Better Auth
 * emits in production. Requests still go through the normal app/API boundary.
 *
 * Two entries rather than one apex-scoped entry: production sets
 * `Domain=hearthscale.com` so `app.` and `admin.` share the session, and
 * `localhost` has no equivalent registrable apex to hang that off. Installing
 * it per origin reproduces the effect the test cares about.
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
  await context.addCookies(
    [E2E_WEB_URL, E2E_ADMIN_URL].map((url) => ({
      name: 'better-auth.session_token',
      value: `${token}.${signature}`,
      url,
      httpOnly: true,
      secure: false,
      sameSite: 'Lax' as const,
      expires: Math.floor(Date.now() / 1000) + 3600,
    })),
  );
}

export { expect } from '@playwright/test';
