import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { createDatabase, createPool } from '@hearthscale/db';
import { entryAt } from '@hearthscale/ui/server';
import { sql } from 'drizzle-orm';
import { config } from '../config.js';

export const CODE_SECONDS = 600;

export function authHash(value: string): string {
  return createHmac('sha256', config.auth.secret).update(value).digest('hex');
}

function key(purpose: string): Buffer {
  return Buffer.from(authHash(`hearthscale-email-${purpose}`), 'hex');
}

export function seal(value: unknown, purpose: 'link' | 'mail'): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(purpose), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

export function unseal(value: string, purpose: 'link' | 'mail'): unknown {
  const bytes = Buffer.from(value, 'base64url');
  const cipher = createDecipheriv('aes-256-gcm', key(purpose), bytes.subarray(0, 12));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString());
}

/** Where a sign-in may return to: a device link's approval page, a
 *  Marketplace entry's page, or a page of the usage dashboard. */
export function returnTarget(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (/^\/api\/link\/[A-Za-z0-9_-]{22}$/.test(value)) return value;
  if (entryAt(value)) return value;
  return URL.canParse(value) && new URL(value).origin === config.dashboardOrigin ? value : null;
}

// A separate one-connection pool leaves the auth adapter's pool available
// while the cross-process lock serializes code replacement and consumption.
const lockDb = config.databaseUrl
  ? createDatabase(createPool({ connectionString: config.databaseUrl, max: 1 }))
  : null;
type Transaction = Parameters<Parameters<NonNullable<typeof lockDb>['transaction']>[0]>[0];

export async function withCodeLock<T>(action: (tx: Transaction) => Promise<T>): Promise<T> {
  if (!lockDb) throw new Error('Authentication database is not configured');
  return lockDb.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(1928467301)`);
    return action(tx);
  });
}
