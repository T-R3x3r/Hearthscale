export * as schema from './schema.js';
export {
  account,
  docsFeedback,
  hs,
  linkedDevice,
  session,
  user,
  verification,
  type DocsOpinion,
  type LinkedDeviceKind,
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
