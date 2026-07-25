import { z } from 'zod';

/**
 * Shared error-code catalog. Runtime errors travel in `inference.error`
 * payloads; parse errors are returned locally by `parseMessage` and are
 * never sent over the wire.
 */
export const ERROR_CODES = [
  // Runtime (sent over the wire)
  'DEVICE_OFFLINE',
  'MODEL_NOT_LOADED',
  'TIMEOUT',
  'CANCELLED',
  'UNAUTHORIZED',
  'INTERNAL',
  // Parse-level (local to parseMessage)
  'MALFORMED_MESSAGE',
  'UNSUPPORTED_VERSION',
  'UNKNOWN_MESSAGE_TYPE',
] as const;

export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

/** Subset of codes valid inside an `inference.error` payload. */
export const wireErrorCodeSchema = z.enum([
  'DEVICE_OFFLINE',
  'MODEL_NOT_LOADED',
  'TIMEOUT',
  'CANCELLED',
  'UNAUTHORIZED',
  'INTERNAL',
]);
export type WireErrorCode = z.infer<typeof wireErrorCodeSchema>;
