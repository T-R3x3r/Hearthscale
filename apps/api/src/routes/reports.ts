import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { lt } from 'drizzle-orm';
import { z } from 'zod';
import { REPORT_FORMAT, type PerformanceReport } from '@hearthscale/contract';
import { modelPerformance, reportNonce } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { perMinute } from '../throttle.js';

/**
 * The daily performance reports of the Servers whose Share usage data
 * switch is on. Each model of a report is stored as a row of its own that names no
 * report and no sender; the nonce is kept apart, for 30 days, only so that a
 * report sent twice is stored once. The caller's address feeds the throttle
 * and is never stored.
 */
export const reportsRouter: Router = Router();

const throttled = perMinute();
const DAY = 86400_000;

const text = z.string().min(1).max(200);
const whole = z.int().min(0);
const measure = z.number().min(0);
const gigabytes = z.int().min(0).max(65536);

const model = z.strictObject({
  model: text,
  build: text,
  format: text,
  quantization: text.exactOptional(),
  sizeGb: z.number().min(0).max(10000),
  params: whole.exactOptional(),
  loads: z
    .strictObject({
      ok: whole,
      failed: whole,
      seconds: measure.exactOptional(),
      context: measure.exactOptional(),
      deviceMib: measure.exactOptional(),
      hostMib: measure.exactOptional(),
    })
    .exactOptional(),
  answers: z
    .strictObject({
      promptPerSecond: measure.exactOptional(),
      answerPerSecond: measure.exactOptional(),
    })
    .exactOptional(),
  jobs: z
    .array(
      z.strictObject({
        kind: z.enum([
          'image',
          'video',
          'music',
          'speech',
          'transcription',
          'separation',
          'upscale',
          'diarization',
        ]),
        ok: whole,
        failed: whole,
        seconds: measure.exactOptional(),
      }),
    )
    .max(4)
    .exactOptional(),
});

const report = z.strictObject({
  format: z.literal(REPORT_FORMAT),
  nonce: z.string().regex(/^[0-9a-f]{32}$/),
  day: z.iso.date(),
  server: text,
  system: z.strictObject({
    os: text,
    osVersion: text.exactOptional(),
    arch: text,
    cpu: text.exactOptional(),
    threads: z.int().min(1).max(1024),
    memoryGb: gigabytes,
    devices: z
      .array(
        z.strictObject({
          name: text,
          memoryGb: gigabytes,
          unified: z.boolean(),
          driver: text.exactOptional(),
        }),
      )
      .max(16),
  }),
  models: z.array(model).min(1).max(64),
}) satisfies z.ZodType<PerformanceReport>;

reportsRouter.post('/reports', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Reports are not taken' });
  if (throttled(req.ip ?? 'unknown')) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ ok: false, error: 'Too many requests; wait a minute' });
  }
  const format = (req.body as { format?: unknown } | undefined)?.format;
  if (typeof format === 'number' && format < REPORT_FORMAT) {
    return res.status(410).json({
      ok: false,
      error: `Report format ${format} is no longer accepted. Update the Server.`,
    });
  }
  const parsed = report.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: 'Malformed report' });
  const { nonce, day, server, system, models } = parsed.data;
  try {
    await db.transaction(async (tx) => {
      const taken = await tx
        .insert(reportNonce)
        .values({ nonce })
        .onConflictDoNothing()
        .returning({ nonce: reportNonce.nonce });
      if (taken.length === 0) return;
      await tx.insert(modelPerformance).values(
        models.map((entry) => ({
          id: randomUUID(),
          day,
          server,
          os: system.os,
          osVersion: system.osVersion ?? null,
          arch: system.arch,
          cpu: system.cpu ?? null,
          threads: system.threads,
          memoryGb: system.memoryGb,
          devices: system.devices,
          model: entry.model,
          build: entry.build,
          format: entry.format,
          quantization: entry.quantization ?? null,
          sizeGb: entry.sizeGb,
          params: entry.params ?? null,
          loads: entry.loads ?? null,
          answers: entry.answers ?? null,
          jobs: entry.jobs ?? null,
        })),
      );
    });
  } catch {
    // The error of a failed query quotes the report's values.
    console.error('[reports] a report was not stored');
    return res.status(503).json({ ok: false, error: 'Reports are not taken' });
  }
  return res.json({ ok: true });
});

/** Deletes the nonces older than 30 days now and once a day after; the
 *  returned function stops it. */
export function startReportSweep(): () => void {
  const db = getDb();
  if (!db) return () => {};
  const sweep = () =>
    db
      .delete(reportNonce)
      .where(lt(reportNonce.receivedAt, new Date(Date.now() - 30 * DAY)))
      .catch((error: unknown) => console.error('[reports] old nonces were not deleted:', error));
  void sweep();
  const timer = setInterval(() => void sweep(), DAY).unref();
  return () => clearInterval(timer);
}
