import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { INSTALL_REPORT_FORMAT, type InstallReport } from '@hearthscale/contract';
import { installReport } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { perMinute } from '../throttle.js';

/**
 * The reports of failed installations, which the Windows installer sends
 * when the person presses Send report on its failure card. Each report is
 * stored whole, as one row with the time it came, and names no sender. The
 * caller's address feeds the throttle and is never stored.
 */
export const installReportsRouter: Router = Router();

const throttled = perMinute();

const text = z.string().max(500);
const whole = z.int().min(0);
/** At these bounds a report stays under its route's 256 kB body limit. */
const list = <T extends z.ZodType>(item: T, most = 16) => z.array(item).max(most);
const library = z.enum(['64-bit', '32-bit', 'arm64', 'damaged', 'missing']);

const report = z.strictObject({
  format: z.literal(INSTALL_REPORT_FORMAT),
  product: z.enum(['hearthscale', 'server']),
  installer: text,
  release: text.nullable(),
  stage: z.string().regex(/^[a-z-]{1,40}$/),
  message: z.string().max(2000),
  system: z.strictObject({
    windows: text,
    arch: z.enum(['x64', 'arm64']),
    cpu: text,
    memoryMib: whole,
    freeDiskMib: whole.nullable(),
    gpus: list(z.strictObject({ name: text, driver: text.nullable() })),
    codePage: whole,
    profileAscii: z.boolean(),
    antivirus: list(text),
    smartAppControl: z.enum(['on', 'evaluation', 'off']).nullable(),
    proxy: z.boolean(),
    elevated: z.boolean(),
  }),
  vcRuntime: text.nullable(),
  libraries: list(
    z.strictObject({
      name: text,
      system32: library,
      path: list(z.strictObject({ folder: text, state: library })),
    }),
  ),
  runtimes: list(
    z.strictObject({
      name: text,
      build: text,
      selected: z.boolean(),
      installed: z.boolean(),
      state: text,
      reason: text.nullable(),
      installError: text.nullable(),
    }),
    32,
  ),
}) satisfies z.ZodType<InstallReport>;

installReportsRouter.post('/install-reports', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Reports are not taken' });
  if (throttled(req.ip ?? 'unknown')) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ ok: false, error: 'Too many requests; wait a minute' });
  }
  const parsed = report.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: 'Malformed report' });
  const { product, installer, release, stage, message } = parsed.data;
  try {
    await db.insert(installReport).values({
      id: randomUUID(),
      product,
      installer,
      release,
      stage,
      message,
      report: parsed.data,
    });
  } catch {
    // The error of a failed query quotes the report's values.
    console.error('[install-reports] a report was not stored');
    return res.status(503).json({ ok: false, error: 'Reports are not taken' });
  }
  return res.status(201).json({ ok: true });
});
