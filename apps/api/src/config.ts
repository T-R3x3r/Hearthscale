/**
 * Central typed config. ALL `process.env` access happens here, once, into a
 * frozen object with safe defaults so the app boots with nothing set.
 */

const port = Number(process.env.PORT ?? 3001);
const nodeEnv = process.env.NODE_ENV ?? 'development';
const publicUrl = (process.env.PUBLIC_URL ?? 'http://localhost:3001').replace(/\/+$/, '');
const siteDomain = (process.env.SITE_DOMAIN ?? '').replace(/^\./, '').trim();

export const config = {
  port,
  nodeEnv,
  production: nodeEnv === 'production',

  /** The built site (`apps/landing/dist`) the api serves at every path it
   *  does not own; unset, the api serves no site. */
  frontendDist: process.env.FRONTEND_DIST ?? '',

  /** Postgres. Unset ⇒ the api still boots; product routes answer 503. */
  databaseUrl: process.env.DATABASE_URL ?? '',

  /** Canonical origin Better Auth uses to construct Google's callback URL. */
  publicUrl,
  /** Apex domain the session cookie is scoped to. */
  siteDomain,
  // Trimmed: these are pasted by hand into secret stores, and a stray
  // leading space in a client id reaches the provider as a different client
  // ("invalid_client"), which is expensive to diagnose from the outside. A
  // provider whose pair is empty is not offered.
  auth: {
    secret: (process.env.BETTER_AUTH_SECRET ?? '').trim(),
    google: {
      clientId: (process.env.GOOGLE_CLIENT_ID ?? '').trim(),
      clientSecret: (process.env.GOOGLE_CLIENT_SECRET ?? '').trim(),
    },
    microsoft: {
      clientId: (process.env.MICROSOFT_CLIENT_ID ?? '').trim(),
      clientSecret: (process.env.MICROSOFT_CLIENT_SECRET ?? '').trim(),
    },
    github: {
      clientId: (process.env.GITHUB_CLIENT_ID ?? '').trim(),
      clientSecret: (process.env.GITHUB_CLIENT_SECRET ?? '').trim(),
    },
    huggingface: {
      clientId: (process.env.HUGGINGFACE_CLIENT_ID ?? '').trim(),
      clientSecret: (process.env.HUGGINGFACE_CLIENT_SECRET ?? '').trim(),
    },
  },
  /** Resend, for the mail the api sends: a password reset link. Both unset
   *  means the api sends no mail, and offers no reset. */
  mail: {
    resendApiKey: (process.env.RESEND_API_KEY ?? '').trim(),
    from: (process.env.MAIL_FROM ?? '').trim(),
  },

  /**
   * Bootstrap for `/admin`. The `user.role` column is the real source of
   * truth; this exists because the first admin cannot be granted through the
   * UI, and hand-editing production Postgres to get one is worse than an env
   * var. Comma-separated, matched case-insensitively against the account's
   * email. Anyone listed is an admin whether or not their row says so.
   */
  adminEmails: (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email !== ''),

  /**
   * Every public surface may initiate auth and receive its final redirect.
   * Better Auth validates the browser's Origin and the `callbackURL` against
   * this list; the OAuth redirect URI itself comes from `baseURL`.
   */
  trustedOrigins: [publicUrl, ...(siteDomain ? [`https://${siteDomain}`] : [])].filter(
    (origin, index, all) => all.indexOf(origin) === index,
  ),
} as const;

export const hasDatabase = (): boolean => config.databaseUrl !== '';

/** Whether the api can send mail, and so offer a password reset. */
export const hasMail = (): boolean => config.mail.resendApiKey !== '' && config.mail.from !== '';

/** Better Auth needs the database and a secret; without them the api serves
 *  no sign-in at all. Email and password always work once it runs. */
export const hasAuth = (): boolean => hasDatabase() && config.auth.secret.length >= 32;

export type SocialProvider = 'google' | 'microsoft' | 'github' | 'huggingface';

/** The social providers with both halves of their credentials set. */
export const socialProviders = (): SocialProvider[] =>
  (['google', 'microsoft', 'github', 'huggingface'] as const).filter(
    (provider) =>
      config.auth[provider].clientId !== '' && config.auth[provider].clientSecret !== '',
  );
