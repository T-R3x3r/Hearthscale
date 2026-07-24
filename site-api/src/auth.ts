/**
 * Better Auth — the auth system (Google OAuth + email/password ready), backed by
 * the Drizzle client and the `user`/`session`/`account`/`verification` tables.
 *
 * Fail-soft: `auth` is `null` unless the DB + secret + Google client are all
 * configured (see config.isAuthConfigured). The app mounts auth routes only when
 * it's non-null, so the static site still boots with nothing set.
 *
 * NOTE: this wiring follows the documented Better Auth API but has not been run
 * against a live database yet — verify the first end-to-end login once
 * DATABASE_URL and the Google credentials are in place.
 */
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { config, isAuthConfigured } from './config.js';
import { getDb } from './db/client.js';
import * as schema from './db/schema.js';

function build() {
  const db = getDb();
  if (!db) return null;
  return betterAuth({
    baseURL: config.publicUrl,
    secret: config.auth.secret,
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    socialProviders: {
      google: {
        clientId: config.auth.googleClientId,
        clientSecret: config.auth.googleClientSecret,
      },
    },
    trustedOrigins: [config.publicUrl],
    advanced: config.siteDomain
      ? { crossSubDomainCookies: { enabled: true, domain: `.${config.siteDomain}` } }
      : {},
  });
}

// Derive the type from build() so it carries the concrete options instantiation
// (Better Auth's Auth type is invariant over its options — the generic default
// isn't assignable from a specific one).
export type Auth = NonNullable<ReturnType<typeof build>>;

export const auth: Auth | null = isAuthConfigured() ? build() : null;
