import { boolean, index, jsonb, pgSchema, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

/**
 * Everything lives in a dedicated `hearthscale` Postgres schema.
 *
 * This is not cosmetic: the database is shared with another project
 * (see `docs/ARCHITECTURE.md` §5), so schema-qualifying every table is what
 * guarantees this project can neither read nor drop a co-tenant's tables. The
 * `schemaFilter` in `drizzle.config.ts` enforces the same boundary for
 * migrations.
 */
export const hs = pgSchema('hearthscale');

// ---------- Better Auth ----------
// Shape follows Better Auth's expected tables. The broker only ever reads
// `session`; everything else is the web app's.

export const user = hs.table('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const session = hs.table(
  'session',
  {
    id: text('id').primaryKey(),
    /**
     * The value the browser presents (the part before the dot in Better Auth's
     * signed cookie). The broker authenticates relay sockets by looking this
     * up, so it is indexed and unique.
     */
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

export const device = hs.table(
  'device',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name'),
    /**
     * SHA-256 of the device token. The plaintext is handed to the client once
     * at pairing and never stored — see the pairing flow in the protocol spec.
     */
    tokenHash: text('token_hash').notNull(),
    /** Mirror of live presence, so the dashboard never queries broker memory. */
    online: boolean('online').notNull().default(false),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    hardware: jsonb('hardware'),
    models: jsonb('models').notNull().default([]),
    /** Set when the device is unpaired; a revoked token is refused at hello. */
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('device_token_hash_idx').on(table.tokenHash),
    index('device_user_id_idx').on(table.userId),
  ],
);

export const pairingCode = hs.table('pairing_code', {
  /** The short user-facing code, e.g. "7GX-K4P". Single use. */
  code: text('code').primaryKey(),
  status: text('status').notNull().$type<'pending' | 'confirmed'>(),
  /** Set by `/internal/pair/confirm` — the account the device will belong to. */
  userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
  deviceName: text('device_name'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
