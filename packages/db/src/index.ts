export * as schema from './schema.js';
export {
  account,
  conversation,
  device,
  hs,
  message,
  pairingCode,
  session,
  user,
  verification,
  type PersistedErrorCode,
  type PersistedFinishReason,
  type PersistedMessageRole,
  type PersistedMessageStatus,
} from './schema.js';
export {
  createDatabase,
  createPool,
  isLocalConnection,
  normalizeConnectionString,
  type ConnectOptions,
  type Database,
  type DbPool,
} from './client.js';
export { migrateToLatest, MIGRATIONS_DIR } from './migrate.js';
