import { createDatabase, createPool, migrateToLatest, type DbPool } from '@hearthscale/db';
import { loadConfig } from './config.js';
import { createLogger, type Logger } from './logger.js';
import { createBroker } from './server.js';
import { DrizzleStore } from './store/drizzle.js';
import { MemoryStore, type Store } from './store/index.js';

/**
 * Process entrypoint. Kept separate from `server.ts` so tests build a broker
 * without ever touching `process.env`, signals, or a real port.
 */
const config = loadConfig();
const logger = createLogger(config.logLevel);

/**
 * Pick a store.
 *
 * Deliberately *not* fail-soft in production. The rest of the stack falls back
 * to a degraded mode when the database is missing (`docs/ARCHITECTURE.md` §4)
 * because a marketing page with no database is still a marketing page. A broker
 * with no database is different: it would run, accept pairings, and lose every
 * one of them on the next deploy — silently. Better to refuse to start.
 */
async function createStore(): Promise<{ store: Store; pool: DbPool | null }> {
  const databaseUrl = process.env.DATABASE_URL ?? '';

  if (!databaseUrl) {
    if (config.production) {
      throw new Error(
        'DATABASE_URL is required in production — refusing to start with an ' +
          'in-memory store, which would silently lose every paired device on restart',
      );
    }
    logger.warn(
      'DATABASE_URL is unset: using the in-memory store. Devices and pairing ' +
        'codes will not survive a restart. Run `docker compose up -d postgres` for a real one.',
    );
    return { store: new MemoryStore(), pool: null };
  }

  const pool = createPool({ connectionString: databaseUrl });
  const db = createDatabase(pool);
  // Idempotent, and the same call the web app makes — whichever process starts
  // first brings the schema up.
  await migrateToLatest(db);
  logger.info('connected to Postgres; migrations up to date');
  return { store: new DrizzleStore(db), pool };
}

const { store, pool } = await createStore();
const broker = createBroker({ config, store, logger });

await broker.listen();

installSignalHandlers(broker.close, pool, logger);

function installSignalHandlers(
  close: () => Promise<void>,
  dbPool: DbPool | null,
  log: Logger,
): void {
  let shuttingDown = false;
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      if (shuttingDown) return;
      shuttingDown = true;
      log.info({ signal }, 'shutting down');
      close()
        .then(() => dbPool?.end())
        .then(
          () => process.exit(0),
          (err: unknown) => {
            log.error({ err }, 'shutdown failed');
            process.exit(1);
          },
        );
    });
  }
}
