import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { account, session, user, verification } from '@hearthscale/db';
import { betterAuth } from 'better-auth';
import { lastLoginMethod } from 'better-auth/plugins';
import { config, hasAuth, hasMail, socialProviders } from '../config.js';
import { getDb } from '../db/client.js';
import { sendMail } from '../mail.js';

/**
 * The Better Auth instance: email and password, and every social provider
 * whose credentials are set. Passwords are hashed by Better Auth itself
 * (scrypt) and never stored in the clear. A person may delete their own
 * account; the deletion needs their password, or a session under a day old
 * when they have none. A forgotten password is reset through a link sent
 * by mail, so the reset exists only where the api can send mail.
 *
 * Fail-soft by design: the API and marketing site still boot when the
 * secret or the database is absent, but no auth routes are mounted and
 * product requests answer 401.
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
    emailAndPassword: {
      enabled: true,
      ...(hasMail() && {
        sendResetPassword: async ({ user, url }: { user: { email: string }; url: string }) => {
          await sendMail(
            user.email,
            'Reset your Hearthscale password',
            `Someone asked to reset the password of the Hearthscale account for ${user.email}. If this was you, open the following link and reset your password. It expires in one hour.\n\n${url}\n\nIf this was not you, you can safely ignore this email.`,
          );
        },
      }),
    },
    socialProviders: Object.fromEntries(
      socialProviders().map((provider) => [provider, config.auth[provider]]),
    ),
    user: { deleteUser: { enabled: true } },
    // The method a sign-in used, in a cookie the browser may read, so the
    // sign-in page can mark it "last used".
    plugins: [lastLoginMethod()],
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
