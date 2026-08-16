export * as schema from './schema.js';
export {
  account,
  conversation,
  device,
  hs,
  linkedDevice,
  message,
  pairingCode,
  session,
  user,
  verification,
  waitlist,
  type PersistedErrorCode,
  type PersistedFinishReason,
  type PersistedMessageRole,
  type PersistedMessageStatus,
  type UserRole,
} from './schema.js';
export {
  createDatabase,
  createPool,
  normalizeConnectionString,
  type ConnectOptions,
  type Database,
  type DbPool,
} from './client.js';
export { migrateToLatest, MIGRATIONS_DIR } from './migrate.js';
