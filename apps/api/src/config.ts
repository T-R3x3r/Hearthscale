/**
 * Central typed config. ALL `process.env` access happens here, once, into a
 * frozen object with safe defaults so the app boots with nothing set.
 */

const port = Number(process.env.PORT ?? 3001);
const nodeEnv = process.env.NODE_ENV ?? 'development';
const publicUrl = (process.env.PUBLIC_URL ?? 'http://localhost:3001').replace(/\/+$/, '');
const siteDomain = (process.env.SITE_DOMAIN ?? '').replace(/^\./, '').trim();
const dashboardUrl = new URL(publicUrl);
dashboardUrl.hostname = `admin.${dashboardUrl.hostname}`;
const fontUrl = new URL(publicUrl);
fontUrl.hostname = `font.${fontUrl.hostname}`;

export const config = {
  port,
  nodeEnv,

  /** The built site (`apps/landing/dist`) the api serves at every path it
   *  does not own; unset, the api serves no site. */
  frontendDist: process.env.FRONTEND_DIST ?? '',

  /** Postgres. Unset ⇒ the api still boots; product routes answer 503. */
  databaseUrl: process.env.DATABASE_URL ?? '',

  /** Canonical origin Better Auth uses to construct Google's callback URL. */
  publicUrl,
  /** Apex domain the session cookie is scoped to. */
  siteDomain,
  /** The usage dashboard's origin: the site's, under `admin.`
   *  (`https://admin.hearthscale.com`). The api serves the dashboard to
   *  every request for that host, and the site's sign-in returns there. */
  dashboardOrigin: dashboardUrl.origin,
  /** The origin of the specimen of Hearthscale Rebellion: the site's, under
   *  `font.` (`https://font.hearthscale.com`), which the api serves from
   *  the built site. */
  fontOrigin: fontUrl.origin,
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
    github: {
      clientId: (process.env.GITHUB_CLIENT_ID ?? '').trim(),
      clientSecret: (process.env.GITHUB_CLIENT_SECRET ?? '').trim(),
    },
    huggingface: {
      clientId: (process.env.HUGGINGFACE_CLIENT_ID ?? '').trim(),
      clientSecret: (process.env.HUGGINGFACE_CLIENT_SECRET ?? '').trim(),
    },
  },
  /** Resend, for the mail the api sends: a sign-in code, and an
   *  organisation's request to the inbox. Key and sender unset means the api
   *  sends no mail and offers no email sign-in; the inbox unset means it takes no
   *  requests. */
  mail: {
    resendApiKey: (process.env.RESEND_API_KEY ?? '').trim(),
    from: (process.env.MAIL_FROM ?? '').trim(),
    to: (process.env.MAIL_TO ?? '').trim(),
  },

  /** The token the registry reads GitHub with: a release, a folder at a
   *  tag, a user. Unset, the reads run unauthenticated under GitHub's
   *  sixty-an-hour limit. The verify token starts a build-verification run
   *  in the verify repository, `owner/name`, and reads its outcome; unset,
   *  no listing is offered the verified mark. */
  github: {
    token: (process.env.GITHUB_TOKEN ?? '').trim(),
    verifyToken: (process.env.GITHUB_VERIFY_TOKEN ?? '').trim(),
    verifyRepo: (process.env.GITHUB_VERIFY_REPO ?? '').trim(),
    /** The App a publisher installs on a source repository. */
    appSlug: (process.env.GITHUB_APP_SLUG ?? 'hearthscale').trim(),
  },

  /** PostHog, where the api forwards usage events: the ingest host and the
   *  project token. Either unset, `/api/telemetry` answers 503 and the api
   *  records no events of its own. */
  posthog: {
    host: (process.env.POSTHOG_HOST ?? '').trim().replace(/\/+$/, ''),
    projectToken: (process.env.POSTHOG_PROJECT_TOKEN ?? '').trim(),
    /** Where the usage dashboard reads the events back with HogQL:
     *  PostHog's app host (`https://eu.posthog.com`), the project's id and
     *  a personal API key with query read access, which never leaves the
     *  api. Any of them unset, the dashboard's pages answer 503. */
    appHost: (process.env.POSTHOG_APP_HOST ?? '').trim().replace(/\/+$/, ''),
    projectId: (process.env.POSTHOG_PROJECT_ID ?? '').trim(),
    personalApiKey: (process.env.POSTHOG_PERSONAL_API_KEY ?? '').trim(),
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

/** Whether the api can send sign-in codes. */
export const hasMail = (): boolean => config.mail.resendApiKey !== '' && config.mail.from !== '';

/** Whether the api can pass a request on to the inbox. */
export const hasInbox = (): boolean => hasMail() && config.mail.to !== '';

/** Whether the api can forward usage events to PostHog. */
export const hasPostHog = (): boolean =>
  config.posthog.host !== '' && config.posthog.projectToken !== '';

/** The variables the usage dashboard reads PostHog with that are unset. */
export const missingPostHogQuery = (): string[] =>
  (
    [
      ['POSTHOG_APP_HOST', config.posthog.appHost],
      ['POSTHOG_PROJECT_ID', config.posthog.projectId],
      ['POSTHOG_PERSONAL_API_KEY', config.posthog.personalApiKey],
    ] as const
  )
    .filter(([, value]) => value === '')
    .map(([name]) => name);

/** Better Auth needs the database and a secret; without them the api serves
 *  no sign-in at all. Email codes also require mail credentials. */
export const hasAuth = (): boolean => hasDatabase() && config.auth.secret.length >= 32;

export type SocialProvider = 'google' | 'github' | 'huggingface';

/** The social providers with both halves of their credentials set. */
export const socialProviders = (): SocialProvider[] =>
  (['google', 'github', 'huggingface'] as const).filter(
    (provider) =>
      config.auth[provider].clientId !== '' && config.auth[provider].clientSecret !== '',
  );
