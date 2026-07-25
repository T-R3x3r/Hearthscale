export * as schema from './schema.js';
export { account, device, hs, pairingCode, session, user, verification } from './schema.js';
export {
  createDatabase,
  createPool,
  normalizeConnectionString,
  type ConnectOptions,
  type Database,
  type DbPool,
} from './client.js';
export { migrateToLatest, MIGRATIONS_DIR } from './migrate.js';
