/**
 * Process entry point: listen, then shut down cleanly. One process, one
 * container. Bind 0.0.0.0 so it's reachable inside Lightsail.
 */
import { createApp } from './app.js';
import { config } from './config.js';
import { runMigrations } from './db/client.js';
import { startCodeMail } from './auth/code-mail.js';
import { startWatch } from './market/registry.js';
import { startMeasuredSpeeds } from './models/measured.js';
import { startModelRefresh } from './models/refresh.js';
import { startReportSweep } from './routes/reports.js';
import { startTelemetryOutbox } from './telemetry/outbox.js';

/** How long a failed migration waits before it is tried again. */
const MIGRATE_RETRY_MS = 30_000;

// Auth and product routes need the shared schema, but a database outage must
// not stop the process: the health check answers 503 until the migration
// lands, so a deployment that cannot migrate is not taken into service. The
// model refresh, which puts in the first data, and the hourly read of the
// measured speeds start once the schema is there.
let stopModelRefresh = (): void => undefined;
let stopMeasuredSpeeds = (): void => undefined;
const migrate = (): Promise<void> =>
  runMigrations().then(
    () => {
      stopModelRefresh = startModelRefresh();
      stopMeasuredSpeeds = startMeasuredSpeeds();
    },
    (err: unknown) => {
      console.error('[api] database migration failed; product routes are unavailable:', err);
      setTimeout(() => void migrate(), MIGRATE_RETRY_MS).unref();
    },
  );
await migrate();

// The registry's five-minute read of every listed repository's releases and
// its hourly count of their downloads.
startWatch();

const stopCodeMail = startCodeMail();
const stopReportSweep = startReportSweep();
const stopTelemetryOutbox = startTelemetryOutbox();
const app = createApp();
const server = app.listen(config.port, '0.0.0.0', (error) => {
  if (error) throw error;
  console.log(`[api] listening on ${config.port} (${config.nodeEnv})`);
});

const shutdown = (sig: string): void => {
  console.log(`[api] ${sig} received, shutting down`);
  stopCodeMail();
  stopReportSweep();
  stopTelemetryOutbox();
  stopModelRefresh();
  stopMeasuredSpeeds();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref(); // hard-exit if close hangs
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
