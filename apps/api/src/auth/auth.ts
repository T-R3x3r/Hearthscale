import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { getAuthenticatorName, passkey } from '@better-auth/passkey';
import { account, passkey as passkeyTable, session, user, verification } from '@hearthscale/db';
import { betterAuth, type GenericEndpointContext } from 'better-auth';
import { APIError } from 'better-auth/api';
import { emailOTP, lastLoginMethod } from 'better-auth/plugins';
import { config, hasAuth, socialProviders, type SocialProvider } from '../config.js';
import { getDb } from '../db/client.js';
import { removePublisher } from '../market/registry.js';
import { countryOf } from '../telemetry/posthog.js';
import { recordApiEvent } from '../telemetry/outbox.js';
import { queueCodeMail } from './code-mail.js';
import { authHash, CODE_SECONDS } from './code-security.js';

/** The sign-in method of the endpoint that made a session: the email code,
 *  a passkey, or the social provider whose callback it is. */
function signInMethod(
  ctx: GenericEndpointContext | null,
): SocialProvider | 'email' | 'passkey' | null {
  if (ctx?.path === '/sign-in/email-otp') return 'email';
  if (ctx?.path === '/passkey/verify-authentication') return 'passkey';
  if (ctx?.path !== '/callback/:id') return null;
  return socialProviders().find((provider) => provider === ctx.params?.id) ?? null;
}

const countryOfRequest = (ctx: GenericEndpointContext | null) =>
  countryOf(ctx?.headers?.get('cf-ipcountry'));

function buildAuth() {
  const db = getDb();
  if (!db) return null;

  return betterAuth({
    appName: 'Hearthscale',
    baseURL: config.publicUrl,
    secret: config.auth.secret,
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: { user, session, account, verification, passkey: passkeyTable },
    }),
    emailAndPassword: { enabled: false },
    session: { expiresIn: 90 * 86400, updateAge: 86400, freshAge: 600 },
    socialProviders: Object.fromEntries(
      socialProviders().map((provider) => [provider, config.auth[provider]]),
    ),
    user: { deleteUser: { enabled: true, beforeDelete: (user) => removePublisher(user.id) } },
    databaseHooks: {
      user: {
        create: {
          after: (user, ctx) =>
            recordApiEvent('account_created', user.id, {}, countryOfRequest(ctx)),
        },
      },
      session: {
        create: {
          after: async (session, ctx) => {
            const method = signInMethod(ctx);
            if (method) {
              await recordApiEvent('signed_in', session.userId, { method }, countryOfRequest(ctx));
            }
          },
        },
      },
    },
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
      // A resident key lets the sign-in page offer a passkey before it knows
      // the account. A passkey is the whole sign-in, so its device must have
      // checked the person with a fingerprint, a face or a PIN.
      passkey({
        origin: config.trustedOrigins,
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        registration: {
          afterVerification: ({ verification }) => {
            const name = getAuthenticatorName(verification.registrationInfo?.aaguid);
            return name ? { name } : undefined;
          },
        },
        authentication: {
          afterVerification: ({ verification }) => {
            if (!verification.authenticationInfo.userVerified)
              throw APIError.fromStatus('UNAUTHORIZED', {
                message: 'The passkey did not verify its user.',
              });
          },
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
