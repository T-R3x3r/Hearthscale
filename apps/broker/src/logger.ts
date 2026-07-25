import { pino, type Logger } from "pino";

export type { Logger };

export function createLogger(level: string): Logger {
  return pino({
    level,
    // Device tokens and session cookies must never reach the log stream.
    redact: {
      paths: [
        "deviceToken",
        "*.deviceToken",
        "payload.deviceToken",
        "headers.cookie",
        "headers.authorization",
      ],
      censor: "[redacted]",
    },
  });
}
