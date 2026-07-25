/**
 * Process entry point: listen, then shut down cleanly. One process, one
 * container. Bind 0.0.0.0 so it's reachable inside Lightsail.
 */
import { createApp } from './app.js';
import { config } from './config.js';
import { runMigrations } from './db/client.js';

// Auth and product routes need the shared schema, but a database outage must
// not take down the marketing page served by this same process.
await runMigrations().catch((err: unknown) => {
  console.error('[api] database migration failed; product routes are unavailable:', err);
});

const app = createApp();
const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(`[api] listening on ${config.port} (${config.nodeEnv})`);
});

const shutdown = (sig: string): void => {
  console.log(`[api] ${sig} received, shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref(); // hard-exit if close hangs
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
