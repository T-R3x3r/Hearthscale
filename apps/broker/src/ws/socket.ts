/**
 * The slice of a WebSocket the planes actually use. `ws`'s WebSocket satisfies
 * it structurally, and so does a five-line fake — which is why the device and
 * browser planes can be unit-tested without opening a port.
 */
export interface PlaneSocket {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- matches the EventEmitter contract
  on(event: string, listener: (...args: any[]) => void): unknown;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

/** Close codes in the private-use range (4000–4999) the broker sends. */
export const CLOSE = {
  REPLACED: 4000,
  HEARTBEAT_TIMEOUT: 4001,
  PROTOCOL_VIOLATION: 4002,
  HELLO_TIMEOUT: 4003,
  UNAUTHORIZED: 4401,
} as const;

/** Normalize a `ws` message payload (string | Buffer | Buffer[]) to text. */
export function toText(data: unknown): string {
  if (typeof data === 'string') return data;
  if (Array.isArray(data)) return Buffer.concat(data as Buffer[]).toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  return String(data);
}
