import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { account, session, user, verification } from '@hearthscale/db';
import { betterAuth } from 'better-auth';
import { config, hasAuth } from '../config.js';
import { getDb } from '../db/client.js';

/**
 * Google-only Better Auth instance.
 *
 * Fail-soft by design: the API and marketing site still boot when credentials
 * are absent, but no auth routes are mounted and product requests answer 401.
 */
function buildAuth() {
  const db = getDb();
  if (!db) return null;

  return betterAuth({
    appName: 'Hearthscale',
    baseURL: config.publicUrl,
    secret: config.auth.secret,
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: { user, session, account, verification },
    }),
    socialProviders: {
      google: {
        clientId: config.auth.googleClientId,
        clientSecret: config.auth.googleClientSecret,
      },
    },
    trustedOrigins: config.trustedOrigins,
    advanced: {
      ...(config.siteDomain
        ? {
            crossSubDomainCookies: {
              enabled: true,
              domain: config.siteDomain,
            },
          }
        : {}),
    },
  });
}

export type Auth = NonNullable<ReturnType<typeof buildAuth>>;
export const auth: Auth | null = hasAuth() ? buildAuth() : null;
