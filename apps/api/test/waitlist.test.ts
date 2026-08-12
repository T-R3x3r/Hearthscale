import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { waitlistRouter } from '../src/routes/waitlist.js';
import { getDb } from '../src/db/client.js';

/**
 * Mounted on a bare Express app with `getDb` mocked. The route's only database
 * work is one insert-or-ignore, so a stub that records the row exercises every
 * branch — validation, the fail-soft 503 when no database is configured, and
 * normalisation — without needing Postgres.
 */
vi.mock('../src/db/client.js', () => ({
  getDb: vi.fn(),
  runMigrations: vi.fn(() => Promise.resolve()),
  closeDb: vi.fn(() => Promise.resolve()),
}));

let server: Server;
let baseUrl: string;
let inserted: string[];

const stubDb = {
  insert: () => ({
    values: (row: { email: string }) => ({
      onConflictDoNothing: () => {
        inserted.push(row.email);
        return Promise.resolve();
      },
    }),
  }),
};

beforeAll(async () => {
  const app = express();
  app.use('/api', express.json());
  app.use('/api', waitlistRouter);
  await new Promise<void>((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

beforeEach(() => {
  inserted = [];
  vi.mocked(getDb).mockReturnValue(stubDb as never);
});

async function post(body: unknown): Promise<Response> {
  return fetch(`${baseUrl}/api/waitlist`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/waitlist', () => {
  it('stores a normalised email and answers ok', async () => {
    const res = await post({ email: '  Person@Example.COM ' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(inserted).toEqual(['person@example.com']);
  });

  it('answers ok again for a repeat signup', async () => {
    expect((await post({ email: 'person@example.com' })).status).toBe(200);
    expect((await post({ email: 'person@example.com' })).status).toBe(200);
  });

  it.each([
    ['a missing email', {}],
    ['an empty email', { email: '' }],
    ['a non-string email', { email: 42 }],
    ['a shapeless address', { email: 'not-an-email' }],
    ['an address with spaces', { email: 'a b@example.com' }],
    ['an address past 254 characters', { email: `${'a'.repeat(250)}@example.com` }],
  ])('rejects %s with 400', async (_label, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(inserted).toEqual([]);
  });

  it('answers 503 when no database is configured', async () => {
    vi.mocked(getDb).mockReturnValue(null);
    const res = await post({ email: 'person@example.com' });
    expect(res.status).toBe(503);
  });
});
