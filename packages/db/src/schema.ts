import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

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
    /**
     * Mirror of the device's granted agent folders, for the settings display
     * list. The device's `agent/policy.json` stays authoritative; this
     * snapshot refreshes on each `device.hello` and goes stale between
     * connects.
     */
    agentFolders: jsonb('agent_folders').notNull().default([]),
    /** Mirror of the device's MCP server statuses — same framing as
     *  `agentFolders`: display only, refreshed per hello, stale between
     *  connects. */
    mcpServers: jsonb('mcp_servers').notNull().default([]),
    /** Mirror of the device's installed skills, including any that failed to
     *  load — display only, same framing again. */
    agentSkills: jsonb('agent_skills').notNull().default([]),
    /** How many notes the agent has recorded on the device. A count, never the
     *  notes: those are the most personal thing the device holds and never
     *  leave it. */
    agentMemoryNotes: integer('agent_memory_notes').notNull().default(0),
    /** Set when the device is unpaired; a revoked token is refused at hello. */
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('device_token_hash_idx').on(table.tokenHash),
    index('device_user_id_idx').on(table.userId),
  ],
);

/**
 * The directory service: one row per iroh device linked to an account
 * (`docs/mvp/11-device-linking.md`). Discovery only — a listing here grants
 * nothing; the device-side grant check and consent card still gate every
 * connection. Successor to the relay-era `device` table, which dies in the
 * webapp-rewiring prune.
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
    name: text('name').notNull(),
    /** SHA-256 of the device token; the plaintext exists only on the device.
     *  Re-linking the same endpoint rotates it. */
    tokenHash: text('token_hash').notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('linked_device_endpoint_id_idx').on(table.endpointId),
    uniqueIndex('linked_device_token_hash_idx').on(table.tokenHash),
    index('linked_device_user_id_idx').on(table.userId),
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

export const conversation = hs.table(
  'conversation',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /**
     * Nullable only so deleting a device later does not delete its chat
     * history. New conversations always require an owned, non-revoked device.
     */
    deviceId: text('device_id').references(() => device.id, { onDelete: 'set null' }),
    model: text('model').notNull(),
    title: text('title').notNull(),
    /**
     * Claimed two at a time inside a transaction (user + assistant), avoiding
     * `max(sequence) + 1` races when two turns land together.
     */
    nextSequence: integer('next_sequence').notNull().default(0),
    /** Sidebar affordance only — pinned conversations render a pin marker. */
    pinned: boolean('pinned').notNull().default(false),
    /**
     * Archived conversations leave the sidebar but keep their messages; the
     * timestamp (not a bool) records when, and doubles as the flag.
     */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    /**
     * Compaction watermark (`docs/mvp/06-agent-harness.md` §7.6): messages at
     * or below this sequence are covered by a summary and are no longer sent
     * to the model. They are **not deleted** — the transcript still renders
     * every one of them. Compaction changes what the model is asked to read,
     * never what the user can read back.
     */
    compactedThroughSequence: integer('compacted_through_sequence'),
    /**
     * The summary standing in for those messages. Conversation metadata rather
     * than a message row: it is not a turn anyone took, it must not appear in
     * the transcript as one, and keeping it here means compaction needs no
     * message-creation route of its own.
     */
    compactionSummary: text('compaction_summary'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('conversation_user_updated_idx').on(table.userId, table.updatedAt, table.id),
    check('conversation_model_not_empty', sql`length(${table.model}) > 0`),
    check('conversation_title_not_empty', sql`length(${table.title}) > 0`),
    check('conversation_next_sequence_nonnegative', sql`${table.nextSequence} >= 0`),
  ],
);

export type PersistedMessageRole = 'system' | 'user' | 'assistant';
export type PersistedMessageStatus = 'streaming' | 'complete' | 'cancelled' | 'error';
export type PersistedFinishReason = 'stop' | 'length' | 'cancelled';
export type PersistedErrorCode =
  'DEVICE_OFFLINE' | 'MODEL_NOT_LOADED' | 'TIMEOUT' | 'CANCELLED' | 'UNAUTHORIZED' | 'INTERNAL';

export const message = hs.table(
  'message',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversation.id, { onDelete: 'cascade' }),
    /**
     * The target that actually answered this turn. It is null for user/system
     * rows and may become null after device deletion; `model` preserves what
     * was selected even then.
     */
    deviceId: text('device_id').references(() => device.id, { onDelete: 'set null' }),
    model: text('model'),
    role: text('role').notNull().$type<PersistedMessageRole>(),
    content: text('content').notNull(),
    status: text('status').notNull().default('complete').$type<PersistedMessageStatus>(),
    /** Broker request id, present on assistant messages only. */
    requestId: text('request_id'),
    finishReason: text('finish_reason').$type<PersistedFinishReason>(),
    errorCode: text('error_code').$type<PersistedErrorCode>(),
    errorMessage: text('error_message'),
    sequence: integer('sequence').notNull(),
    /**
     * The browser sends full accumulated content plus a monotonic revision.
     * SQL only accepts a higher revision, so delayed saves cannot move a
     * streamed answer backwards.
     */
    revision: integer('revision').notNull().default(0),
    /**
     * An agent turn's ordered tool activity: the wire's part list minus the
     * requestId this row already implies. Rides the same revision-guarded
     * writes as `content`.
     */
    parts: jsonb('parts').notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('message_conversation_sequence_idx').on(table.conversationId, table.sequence),
    uniqueIndex('message_request_id_idx').on(table.requestId),
    check('message_sequence_nonnegative', sql`${table.sequence} >= 0`),
    check('message_revision_nonnegative', sql`${table.revision} >= 0`),
    check('message_model_not_empty', sql`${table.model} is null or length(${table.model}) > 0`),
    check('message_role_valid', sql`${table.role} in ('system', 'user', 'assistant')`),
    check(
      'message_status_valid',
      sql`${table.status} in ('streaming', 'complete', 'cancelled', 'error')`,
    ),
    check(
      'message_finish_reason_valid',
      sql`${table.finishReason} is null or ${table.finishReason} in ('stop', 'length', 'cancelled')`,
    ),
    check(
      'message_error_code_valid',
      sql`${table.errorCode} is null or ${table.errorCode} in ('DEVICE_OFFLINE', 'MODEL_NOT_LOADED', 'TIMEOUT', 'CANCELLED', 'UNAUTHORIZED', 'INTERNAL')`,
    ),
    check(
      'message_state_consistent',
      sql`
        (
          ${table.role} in ('system', 'user')
          and ${table.status} = 'complete'
          and ${table.deviceId} is null
          and ${table.model} is null
          and ${table.requestId} is null
          and ${table.finishReason} is null
          and ${table.errorCode} is null
          and ${table.errorMessage} is null
        )
        or
        (
          ${table.role} = 'assistant'
          and ${table.model} is not null
          and ${table.requestId} is not null
          and (
            (
              ${table.status} = 'streaming'
              and ${table.finishReason} is null
              and ${table.errorCode} is null
              and ${table.errorMessage} is null
            )
            or (
              ${table.status} = 'complete'
              and ${table.finishReason} in ('stop', 'length')
              and ${table.errorCode} is null
              and ${table.errorMessage} is null
            )
            or (
              ${table.status} = 'cancelled'
              and ${table.finishReason} = 'cancelled'
              and ${table.errorCode} is null
              and ${table.errorMessage} is null
            )
            or (
              ${table.status} = 'error'
              and ${table.finishReason} is null
              and ${table.errorCode} is not null
              and ${table.errorMessage} is not null
            )
          )
        )
      `,
    ),
  ],
);

// ---------- Marketing ----------

/**
 * The Hearth Agent waitlist — the one thing the marketing page ever writes.
 * The email is the key: signing up twice is a no-op, not an error, so the
 * endpoint can stay idempotent and never leak whether an address is known.
 */
export const waitlist = hs.table('waitlist', {
  email: text('email').primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
