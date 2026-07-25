import { describe, expect, it } from 'vitest';
import { isLocalConnection, normalizeConnectionString } from '../src/client.js';

const PLANETSCALE =
  'postgresql://role:pw@abc.pg.psdb.cloud:5432/hearthscale?sslmode=verify-full&sslrootcert=system';
const LOCAL = 'postgres://postgres:postgres@127.0.0.1:5433/hearthscale';

describe('normalizeConnectionString', () => {
  it('strips the libpq TLS params PlanetScale rejects as startup parameters', () => {
    const { url } = normalizeConnectionString(PLANETSCALE);
    for (const param of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) {
      expect(url).not.toContain(param);
    }
    // Everything that identifies the database must survive the rewrite.
    expect(url).toContain('abc.pg.psdb.cloud:5432/hearthscale');
  });

  it('enables TLS for a remote host even with no sslmode in the URL', () => {
    // The failure this guards: someone trims the query string and the app
    // silently dials a shared production database in plaintext.
    expect(normalizeConnectionString('postgres://u:p@db.example.com:5432/x').ssl).toBe(true);
    expect(normalizeConnectionString(PLANETSCALE).ssl).toBe(true);
  });

  it('leaves TLS off for the local docker-compose database', () => {
    expect(normalizeConnectionString(LOCAL).ssl).toBe(false);
    expect(normalizeConnectionString('postgres://u:p@localhost:5432/x').ssl).toBe(false);
  });

  it('honours an explicit sslmode=disable, and an explicit sslmode locally', () => {
    expect(normalizeConnectionString('postgres://u:p@db.example.com/x?sslmode=disable').ssl).toBe(
      false,
    );
    expect(normalizeConnectionString('postgres://u:p@127.0.0.1/x?sslmode=require').ssl).toBe(true);
  });

  it('hands back a non-URL untouched rather than corrupting it', () => {
    expect(normalizeConnectionString('not a url')).toEqual({ url: 'not a url', ssl: false });
  });
});

describe('isLocalConnection', () => {
  it('recognises the local hosts and nothing else', () => {
    expect(isLocalConnection(LOCAL)).toBe(true);
    expect(isLocalConnection('postgres://u:p@localhost:5432/x')).toBe(true);
    expect(isLocalConnection('postgres://u:p@[::1]:5432/x')).toBe(true);
    expect(isLocalConnection(PLANETSCALE)).toBe(false);
    expect(isLocalConnection('not a url')).toBe(false);
  });
});
