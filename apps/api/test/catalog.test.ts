import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { catalogSchema, catalogProblems } from '@hearthscale/protocol';

import { catalogRouter } from '../src/routes/catalog.js';
import { MODEL_CATALOG } from '../src/catalog-data.js';

/**
 * Mounted on a bare Express app rather than the real one.
 *
 * The catalog route touches no database and no session — that is the point of
 * it, since the desktop client fetches this before it has a device token — so
 * the test should not need Postgres either. The other suites in here do, and
 * requiring it for a static list would make this the slowest cheap test in the
 * repo.
 */
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use('/api', catalogRouter);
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

describe('GET /api/catalog', () => {
  /**
   * The Rust client deserialises into a struct with a single `catalog` field.
   * Renaming or unwrapping this envelope breaks every install at startup, and
   * nothing in either type system spans the two languages to catch it.
   */
  it('wraps the catalog in the envelope the client parses', async () => {
    const response = await fetch(`${baseUrl}/api/catalog`);

    expect(response.status).toBe(200);
    // `json()` is `unknown`, which is the honest type — the assertions below
    // are what make it a catalog.
    const body = (await response.json()) as { ok?: unknown; catalog?: unknown };
    expect(body.ok).toBe(true);
    expect(() => catalogSchema.parse(body.catalog)).not.toThrow();
  });

  /** Onboarding shows a recommendation before pairing, so there is no token to send. */
  it('needs no credentials', async () => {
    const response = await fetch(`${baseUrl}/api/catalog`);
    expect(response.status).toBe(200);
  });

  it('is cacheable, but not for long', async () => {
    const response = await fetch(`${baseUrl}/api/catalog`);
    const header = response.headers.get('cache-control') ?? '';

    expect(header).toContain('public');
    // Short enough that a corrected sha256 reaches clients in minutes. A
    // wrong digest fails every download, so this is the blast radius of a bad
    // catalog entry.
    const maxAge = Number(/max-age=(\d+)/.exec(header)?.[1]);
    expect(maxAge).toBeGreaterThan(0);
    expect(maxAge).toBeLessThanOrEqual(600);
  });
});

describe('the catalog we serve', () => {
  it('is coherent', () => {
    // catalog-data.ts throws at import if this fails, so reaching here at all
    // is most of the assertion; this states it rather than relying on it.
    expect(catalogProblems(MODEL_CATALOG)).toEqual([]);
  });

  /**
   * The client picks the largest model whose `minMemoryBytes` fits, so two
   * entries claiming the same floor make the choice depend on array order.
   */
  it('gives every model a distinct memory floor', () => {
    const floors = MODEL_CATALOG.models.map((m) => m.minMemoryBytes);
    expect(new Set(floors).size).toBe(floors.length);
  });
});
