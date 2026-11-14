import type {
  ApiEvent,
  InstallReport,
  OfferedModel,
  ReportAnswers,
  ReportDevice,
  ReportJobs,
  ReportLoads,
} from '@hearthscale/contract';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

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

export const passkey = hs.table(
  'passkey',
  {
    id: text('id').primaryKey(),
    name: text('name'),
    publicKey: text('public_key').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    credentialID: text('credential_id').notNull(),
    /** The authenticator's signature counter, an unsigned 32-bit value. */
    counter: bigint('counter', { mode: 'number' }).notNull(),
    deviceType: text('device_type').notNull(),
    backedUp: boolean('backed_up').notNull(),
    transports: text('transports'),
    aaguid: text('aaguid'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('passkey_user_idx').on(table.userId),
    uniqueIndex('passkey_credential_idx').on(table.credentialID),
  ],
);

export const signInRequest = hs.table(
  'sign_in_request',
  {
    id: text('id').primaryKey(),
    emailHash: text('email_hash').notNull(),
    ipHash: text('ip_hash').notNull(),
    kind: text('kind').notNull().$type<'send' | 'verify'>(),
    sent: boolean('sent').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('sign_in_request_created_idx').on(table.createdAt),
    index('sign_in_request_email_idx').on(table.emailHash, table.createdAt),
    index('sign_in_request_ip_idx').on(table.ipHash, table.createdAt),
  ],
);

export const signInMail = hs.table('sign_in_mail', {
  id: text('id').primaryKey(),
  emailHash: text('email_hash').notNull().unique(),
  payload: text('payload').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  attemptAt: timestamp('attempt_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Product ----------

/** Which of a machine's two identities a row names: the platform daemon, or
 *  the inference daemon that serves models. */
export type LinkedDeviceKind = 'platform' | 'inference';

/**
 * The directory service: one row per iroh device linked to an account. A
 * Server lets in every device listed on its own account. No
 * `last_seen_at`: the directory records nothing about when a device is used.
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
    /** The other program on the same computer; partners only while both rows
     *  are live and each names the other. */
    partnerId: text('partner_id'),
    /** SHA-256 of the device token; the plaintext exists only on the device.
     *  Re-linking the same endpoint rotates it. */
    tokenHash: text('token_hash').notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    /** A link lasts a year from when it is made, and re-linking makes it
     *  again; after that its token reads nothing. */
    expiresAt: timestamp('expires_at', { withTimezone: true })
      .notNull()
      .default(sql`now() + interval '1 year'`),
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

// ---------- The marketplace ----------

/** What a package holds, as the scan derives it: an `app.json` with
 *  surfaces, one with none, one with MCP servers and nothing else, or a
 *  theme's `manifest.json`. */
export type MarketKind = 'app' | 'headless' | 'connector' | 'theme';

/** `listed` is in the catalogue; `withheld` has no version that passed the
 *  scan; `archived` was taken down by its publisher; `removed` by an admin,
 *  or with its publisher's account. */
export type MarketState = 'listed' | 'withheld' | 'archived' | 'removed';

/**
 * One entry of the catalogue: the repository it is read from, who owns
 * it, whether it is listed, and the published row as the daemon and the
 * site read it. Every row is a package a publisher submitted. A row
 * outlives its publisher's account as a removed row with no owner, so
 * nobody else takes its id or its repository.
 */
export const marketEntry = hs.table(
  'market_entry',
  {
    /** The entry id, global across the kinds. */
    id: text('id').primaryKey(),
    kind: text('kind').notNull().$type<MarketKind>(),
    /** The publisher's account; null only on a removed row. */
    ownerUserId: text('owner_user_id').references(() => user.id, { onDelete: 'restrict' }),
    /** `owner/name` of the public repository whose releases are read; a
     *  repository that releases several packages holds one row each. */
    repo: text('repo').notNull(),
    /** `owner/name` of the source repository the Hearthscale GitHub App
     *  reads for build verification, once the publisher linked one. */
    sourceRepo: text('source_repo'),
    /** The release tag a verify run was started for and whose outcome has
     *  not been read yet; null while nothing is in flight. */
    verifyTag: text('verify_tag'),
    state: text('state').notNull().$type<MarketState>(),
    /** The published entry, as `GET /api/market` answers it; null while no
     *  version has passed. */
    entry: jsonb('entry'),
    featured: boolean('featured').notNull().default(false),
    /** The `ETag` of the last `releases/latest` answer, so the watch's next
     *  read is free while nothing changed. */
    releaseEtag: text('release_etag'),
    /** How many times GitHub served the entry's asset, summed over every
     *  release at the last count. */
    downloads: bigint('downloads', { mode: 'number' }).notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'market_entry_kind_valid',
      sql`${table.kind} in ('app', 'headless', 'connector', 'theme')`,
    ),
    check(
      'market_entry_state_valid',
      sql`${table.state} in ('listed', 'withheld', 'archived', 'removed')`,
    ),
    check(
      'market_entry_owner_kept',
      sql`${table.ownerUserId} is not null or ${table.state} = 'removed'`,
    ),
    index('market_entry_repo_idx').on(table.repo),
    index('market_entry_owner_idx').on(table.ownerUserId),
    index('market_entry_state_idx').on(table.state),
  ],
);

/**
 * A release an entry listed before the one it lists now: its published
 * entry as it stood when a newer release took its place. The catalogue
 * answers a Hearthscale that does not meet the lowest version of the
 * listed release with the newest of these it meets.
 */
export const marketRelease = hs.table(
  'market_release',
  {
    entryId: text('entry_id')
      .notNull()
      .references(() => marketEntry.id, { onDelete: 'cascade' }),
    /** The release tag. */
    version: text('version').notNull(),
    /** The published entry of the release, as the catalogue answers it. */
    entry: jsonb('entry').notNull(),
    /** When a newer release took its place. */
    replacedAt: timestamp('replaced_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.entryId, table.version] })],
);

/**
 * One account's rating of one entry, from one to five stars; the
 * catalogue shows only their mean and count. A rating goes with its entry
 * and with its account.
 */
export const marketRating = hs.table(
  'market_rating',
  {
    entryId: text('entry_id')
      .notNull()
      .references(() => marketEntry.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    stars: integer('stars').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.entryId, table.userId] }),
    check('market_rating_stars_valid', sql`${table.stars} between 1 and 5`),
    index('market_rating_user_idx').on(table.userId),
  ],
);

export type ScanLevel = 'error' | 'warning' | 'pass';

/** One finding of a scan, in one of its sections. */
export interface ScanFinding {
  section:
    'archive' | 'manifest' | 'imports' | 'code' | 'network' | 'pictures' | 'theme' | 'source';
  level: ScanLevel;
  message: string;
  /** The file and line the finding names, where there is one. */
  file?: string;
  line?: number;
}

/**
 * One scan of one release: every finding, and whether the release was
 * listed. The latest scan per entry is what the publisher's dashboard
 * shows.
 */
export const marketScan = hs.table(
  'market_scan',
  {
    id: text('id').primaryKey(),
    entryId: text('entry_id')
      .notNull()
      .references(() => marketEntry.id, { onDelete: 'cascade' }),
    /** The release tag the scan read. */
    version: text('version').notNull(),
    findings: jsonb('findings').notNull().$type<ScanFinding[]>(),
    /** Whether the release passed with no error. */
    passed: boolean('passed').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('market_scan_entry_idx').on(table.entryId, table.createdAt)],
);

// ---------- Performance reports ----------

/**
 * The nonce of each performance report taken, kept only so that a report
 * sent twice is stored once, and deleted 30 days after it came. No other
 * table names a nonce.
 */
export const reportNonce = hs.table(
  'report_nonce',
  {
    nonce: text('nonce').primaryKey(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('report_nonce_received_idx').on(table.receivedAt)],
);

/**
 * How one model ran on one computer in one week, from a performance report,
 * with that computer's system copied onto the row. A row names no report,
 * no nonce, no address and no time of arrival.
 */
export const modelPerformance = hs.table(
  'model_performance',
  {
    id: text('id').primaryKey(),
    /** The Monday, in UTC, of the week the report covers. */
    week: date('week', { mode: 'string' }).notNull(),
    /** The Server's version. */
    server: text('server').notNull(),
    os: text('os').notNull(),
    osVersion: text('os_version'),
    arch: text('arch').notNull(),
    cpu: text('cpu'),
    threads: integer('threads').notNull(),
    memoryGb: integer('memory_gb').notNull(),
    devices: jsonb('devices').notNull().$type<ReportDevice[]>(),
    model: text('model').notNull(),
    build: text('build').notNull(),
    format: text('format').notNull(),
    quantization: text('quantization'),
    sizeGb: doublePrecision('size_gb').notNull(),
    params: bigint('params', { mode: 'number' }),
    loads: jsonb('loads').$type<ReportLoads>(),
    answers: jsonb('answers').$type<ReportAnswers>(),
    jobs: jsonb('jobs').$type<ReportJobs[]>(),
  },
  (table) => [
    index('model_performance_model_idx').on(table.model),
    index('model_performance_week_idx').on(table.week),
  ],
);

// ---------- Install reports ----------

/**
 * One report of a failed installation, which the person sent from the
 * installer's failure card: when it came, the fields the dashboard lists
 * it by, and the whole report. No column names the sender, and no row is
 * deleted on its own.
 */
export const installReport = hs.table(
  'install_report',
  {
    id: text('id').primaryKey(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    product: text('product').notNull().$type<InstallReport['product']>(),
    /** The installer's version. */
    installer: text('installer').notNull(),
    release: text('release'),
    stage: text('stage').notNull(),
    message: text('message').notNull(),
    report: jsonb('report').notNull().$type<InstallReport>(),
  },
  (table) => [
    check('install_report_product_valid', sql`${table.product} in ('hearthscale', 'server')`),
    index('install_report_received_idx').on(table.receivedAt),
  ],
);

// ---------- Recommended models ----------

/** What the refresh job reads to make a row's files: the repository of its
 *  weights, the quantizations on offer, every one its files' names tell where
 *  none are named, whether the model reads pictures and the projector it reads
 *  them with, the part its weights fill, and the companions that lie in other
 *  repositories. */
export interface ModelRecipe {
  repo: string;
  quants?: string[];
  vision?: boolean;
  projector?: string;
  part?: string;
  companions?: { part: string; repo: string; path: string }[];
}

/** One quantization of a model with its exact files. */
export type ModelVariant = Pick<OfferedModel, 'quantization' | 'files' | 'source'>;

/** A model's words and settings, the same for each of its quantizations. */
export type ModelBase = Omit<OfferedModel, 'quantization' | 'files' | 'source' | 'license'>;

/** How the ranking weighs a computer. */
export interface ModelRanking {
  /** The speed a text model must reach at least, in estimated tokens a second. */
  floorTokensPerSecond: number;
  /** The billions of parameters each kind of memory works through a second. */
  rates: { graphics: number; system: number; shared: number };
  /** The ids of the small text model, in the order the first install tries them. */
  small: string[];
  /** The fewest bits a quantization may have. */
  leastBits: number;
  /** The graphics memory a row the job makes needs for each billion of the
   *  parameters a token uses, in MiB; an admin changes the row's own floor. */
  graphicsMibPerBillion: number;
  /** The context a chat model must hold, in tokens, which every answer states:
   *  the shell's first turn of its default app, as measured on a real run. */
  contextTokens: number;
  /** The licence names that limit commercial use though the names do not say so. */
  limitingLicenses: string[];
  /** The most rows an answer holds of one kind. */
  limit: number;
}

/** What the last refresh did, for the dashboard. */
export interface ModelRefreshRecord {
  at: string;
  /** The models canirun.ai listed. */
  read: number;
  /** The rows whose files were read from Hugging Face. */
  resolved: number;
  /** Models of canirun.ai the job could make no row of, with its words why. */
  unresolved: { id: string; words: string }[];
  /** Why the refresh read nothing from canirun.ai. */
  failure?: string;
}

/** The version of each piece of the first data the database took in: each row
 *  by its id, each usual part by its family, role, repository and file, and the
 *  ranking. A piece never taken in is at 0. */
export interface ModelSeeded {
  rows: Record<string, number>;
  parts: Record<string, number>;
  ranking: number;
}

/**
 * One model a Server may be offered. `origin` tells a row the refresh job made
 * from canirun.ai from a row a person or the first data added. `recipe` is what
 * the job reads again; a row with none keeps its files. `pin`, `hidden` and
 * `graphicsFloorMib` are an admin's: no refresh touches them. `edited` marks a
 * row an admin changed, which a newer version of the first data leaves as it is.
 */
export const modelOffer = hs.table(
  'model_offer',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    origin: text('origin').notNull().$type<'canirun' | 'data'>(),
    canirunId: text('canirun_id').unique(),
    recipe: jsonb('recipe').$type<ModelRecipe>(),
    base: jsonb('base').notNull().$type<ModelBase>(),
    /** Best first. */
    variants: jsonb('variants').notNull().$type<ModelVariant[]>(),
    /** canirun.ai's quality score, from Artificial Analysis. */
    quality: doublePrecision('quality'),
    /** The month of the release, as `YYYY-MM`. */
    released: text('released'),
    /** The model's parameters, and those a token uses, in billions. */
    params: doublePrecision('params'),
    activeParams: doublePrecision('active_params'),
    licenseName: text('license_name'),
    licenseCommercial: boolean('license_commercial').notNull().default(true),
    /** Lower ranks first, above any row with none. */
    pin: integer('pin'),
    hidden: boolean('hidden').notNull().default(false),
    /** The graphics memory a computer must have to be offered the row. */
    graphicsFloorMib: integer('graphics_floor_mib'),
    /** Why the last refresh could not read the row's files. */
    problem: text('problem'),
    edited: boolean('edited').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('model_offer_origin_valid', sql`${table.origin} in ('canirun', 'data')`),
    index('model_offer_kind_idx').on(table.kind),
  ],
);

/**
 * A file models of one family usually load for one role, for a Server to offer
 * where a model's own repository leaves the role open. `family` is the Server's
 * name of the family. Each row pins its file to a revision and a checksum.
 * `edited` marks a part an admin changed, which a newer version of the first
 * data leaves as it is.
 */
export const modelPart = hs.table(
  'model_part',
  {
    id: serial('id').primaryKey(),
    family: text('family').notNull(),
    role: text('role').notNull(),
    /** Lower ranks first within a family's role. */
    rank: integer('rank').notNull(),
    repo: text('repo').notNull(),
    path: text('path').notNull(),
    revision: text('revision').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    sha256: text('sha256').notNull(),
    licenseName: text('license_name'),
    licenseCommercial: boolean('license_commercial').notNull().default(true),
    edited: boolean('edited').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('model_part_file_idx').on(table.family, table.role, table.repo, table.path),
  ],
);

/** The ranking's settings under `ranking`, the last refresh under `refresh` and
 *  the first data the database took in under `seeded`. `edited` marks a setting
 *  an admin changed, which a newer version of the first data leaves as it is. */
export const modelSetting = hs.table('model_setting', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull().$type<ModelRanking | ModelRefreshRecord | ModelSeeded>(),
  edited: boolean('edited').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Usage events ----------

/**
 * The usage id of an account: the random id that the account's usage
 * events carry in place of the account's own id, and the only record of
 * which account they belong to. The row is deleted with its account, which
 * leaves the events already sent with nothing that names the account.
 */
export const usageId = hs.table('usage_id', {
  /** 32 letters and digits, as Better Auth makes an id. */
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: 'cascade' }),
});

/**
 * A device, by the `device_id` of its usage events, that an admin left out
 * of the usage dashboard's figures: a computer of the people who make
 * Hearthscale, where its tests and builds run.
 */
export const excludedDevice = hs.table('excluded_device', {
  deviceId: text('device_id').primaryKey(),
  excludedAt: timestamp('excluded_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * The api's own usage events (an account made, a sign-in, a device linked)
 * until PostHog takes them. A row is deleted once PostHog took its event,
 * 30 days after it was recorded, or with its account, through the usage id
 * its event carries.
 */
export const telemetryOutbox = hs.table(
  'telemetry_outbox',
  {
    /** The event's own id, which PostHog keeps as its `uuid`. */
    id: text('id').primaryKey(),
    /** The event's `distinct_id`. */
    usageId: text('usage_id')
      .notNull()
      .references(() => usageId.id, { onDelete: 'cascade' }),
    event: jsonb('event').notNull().$type<ApiEvent>(),
    /** The caller's country as Cloudflare named it, when it named one. */
    country: text('country'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('telemetry_outbox_created_idx').on(table.createdAt)],
);
