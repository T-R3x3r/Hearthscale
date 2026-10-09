import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { account, session, user, verification } from '@hearthscale/db';
import { betterAuth } from 'better-auth';
import { emailOTP, lastLoginMethod } from 'better-auth/plugins';
import { config, hasAuth, socialProviders } from '../config.js';
import { getDb } from '../db/client.js';
import { removePublisher } from '../market/registry.js';
import { queueCodeMail } from './code-mail.js';
import { authHash, CODE_SECONDS } from './code-security.js';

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
    emailAndPassword: { enabled: false },
    session: { expiresIn: 90 * 86400, updateAge: 86400, freshAge: 600 },
    socialProviders: Object.fromEntries(
      socialProviders().map((provider) => [provider, config.auth[provider]]),
    ),
    user: { deleteUser: { enabled: true, beforeDelete: (user) => removePublisher(user.id) } },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: CODE_SECONDS,
        allowedAttempts: 3,
        storeOTP: { hash: async (otp) => authHash(`otp:${otp}`) },
        resendStrategy: 'rotate',
        async sendVerificationOTP({ email, otp, type }, ctx) {
          if (type !== 'sign-in') throw new Error('Only sign-in codes are supported');
          await queueCodeMail(email, otp, ctx?.headers?.get('x-hearthscale-return-to'));
        },
      }),
      lastLoginMethod({
        customResolveMethod: (ctx) => (ctx.path === '/sign-in/email-otp' ? 'email' : null),
      }),
    ],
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
