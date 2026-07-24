/**
 * Process entry point: run migrations, then listen, then shut down cleanly.
 * One process, one container. Bind 0.0.0.0 so it's reachable inside Lightsail.
 */
import { createApp } from './app.js';
import { config } from './config.js';
import { ensureMigrations } from './db/migrate.js';
import { closeDb } from './db/client.js';

async function main(): Promise<void> {
  await ensureMigrations(); // apply pending migrations before accepting traffic (no-op with no DB)

  const app = createApp();
  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`[api] listening on ${config.port} (${config.nodeEnv})`);
  });

  const shutdown = (sig: string): void => {
    console.log(`[api] ${sig} received, shutting down`);
    server.close(() => void closeDb().finally(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref(); // hard-exit if close hangs
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('[api] failed to start:', err);
  process.exit(1);
});
