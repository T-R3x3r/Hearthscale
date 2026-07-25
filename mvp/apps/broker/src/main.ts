import { loadConfig } from "./config.js";
import { createLogger } from "./logger.js";
import { createBroker } from "./server.js";
import { MemoryStore } from "./store/index.js";

/**
 * Process entrypoint. Kept separate from `server.ts` so tests build a broker
 * without ever touching `process.env`, signals, or a real port.
 */
const config = loadConfig();
const logger = createLogger(config.logLevel);

// TODO(apps/web): swap for the Drizzle-backed store once `apps/web` owns the
// Postgres schema (see `src/store/types.ts`). Until then devices and pairing
// codes live for as long as the process does.
const store = new MemoryStore();

const broker = createBroker({ config, store, logger });

await broker.listen();

let shuttingDown = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "shutting down");
    broker.close().then(
      () => process.exit(0),
      (err: unknown) => {
        logger.error({ err }, "shutdown failed");
        process.exit(1);
      },
    );
  });
}
