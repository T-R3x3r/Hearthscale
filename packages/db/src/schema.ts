import { sql } from 'drizzle-orm';
import { boolean, check, index, pgSchema, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

/**
 * Everything lives in a dedicated `hearthscale` Postgres schema.
 *
 * This is not cosmetic: the database is shared with another project, so
 * schema-qualifying every table is what
 * guarantees this project can neither read nor drop a co-tenant's tables. The
 * `schemaFilter` in `drizzle.config.ts` enforces the same boundary for
 * migrations.
 */
export const hs = pgSchema('hearthscale');

// ---------- Better Auth ----------
// Shape follows Better Auth's expected tables.

export type UserRole = 'user' | 'admin';

export const user = hs.table(
  'user',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: text('image'),
    /**
     * Access to `/admin`. Not a Better Auth field — the adapter only ever
     * writes the columns above, so the DB default is what a newly signed-up
     * account gets. Grant with `update hearthscale."user" set role = 'admin'`,
     * or bootstrap the first one through the API's `ADMIN_EMAILS`.
     */
    role: text('role').notNull().default('user').$type<UserRole>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check('user_role_valid', sql`${table.role} in ('user', 'admin')`)],
);

export const session = hs.table(
  'session',
  {
    id: text('id').primaryKey(),
    /** The value the browser presents (the part before the dot in Better
     *  Auth's signed cookie). Indexed and unique so a cookie lookup is one
     *  read. */
    token: text('token').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('session_token_idx').on(table.token)],
);

export const account = hs.table('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const verification = hs.table('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Product ----------

/** Which of a machine's two identities a row names: the platform daemon, or
 *  the inference daemon that serves models. */
export type LinkedDeviceKind = 'platform' | 'inference';

/**
 * The directory service: one row per iroh device linked to an account
 * (`docs/archive/PLATFORM.md` §11). Discovery only — a listing here grants
 * nothing; the device-side grant check and consent card still gate every
 * connection. No `last_seen_at`: a timestamp that leaves the machine is
 * telemetry.
 */
export const linkedDevice = hs.table(
  'linked_device',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** The device's iroh public key (hex) — its identity everywhere. */
    endpointId: text('endpoint_id').notNull(),
    /** A machine holds one of each, under two different keys, so the picker
     *  can offer only the devices that serve models. */
    kind: text('kind').notNull().$type<LinkedDeviceKind>(),
    name: text('name').notNull(),
    /** SHA-256 of the device token; the plaintext exists only on the device.
     *  Re-linking the same endpoint rotates it. */
    tokenHash: text('token_hash').notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('linked_device_endpoint_id_idx').on(table.endpointId),
    uniqueIndex('linked_device_token_hash_idx').on(table.tokenHash),
    index('linked_device_user_id_idx').on(table.userId),
  ],
);

export type DocsOpinion = 'good' | 'bad';

/**
 * What a reader said of a documentation page: which page, whether the
 * guide was good or bad, and the words they left, if any. Nothing names
 * the reader; the address of the page is the whole key.
 */
export const docsFeedback = hs.table(
  'docs_feedback',
  {
    id: text('id').primaryKey(),
    /** The page's address on the site, `/docs/app/start/install`. */
    path: text('path').notNull(),
    opinion: text('opinion').notNull().$type<DocsOpinion>(),
    message: text('message').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('docs_feedback_opinion_valid', sql`${table.opinion} in ('good', 'bad')`),
    index('docs_feedback_path_idx').on(table.path),
  ],
);
