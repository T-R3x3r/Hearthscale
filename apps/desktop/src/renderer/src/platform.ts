/**
 * The renderer's client of the platform: the shared client package over a
 * transport the main process provides, so this window's attachment token
 * and its one event stream never leave main. One client per window.
 */
import { ClientError, connect, type ErrorCode, type Transport } from '@hearthscale/client';

const streams = new Map<
  string,
  { push(chunk: Uint8Array): void; end(): void; fail(reason: string): void }
>();
let relaying = false;

/** Turns the frames the main process relays into a byte stream. */
function stream(id: string): ReadableStream<Uint8Array> {
  if (!relaying) {
    relaying = true;
    window.hearthscale.platform.onStream((streamId, frame) => {
      const held = streams.get(streamId);
      if (!held) return;
      if ('chunk' in frame) held.push(frame.chunk);
      else if ('end' in frame) held.end();
      else held.fail(frame.error);
    });
  }
  return new ReadableStream<Uint8Array>({
    start(controller) {
      streams.set(id, {
        push: (chunk) => controller.enqueue(chunk),
        end: () => {
          streams.delete(id);
          controller.close();
        },
        fail: (reason) => {
          streams.delete(id);
          controller.error(new Error(reason));
        },
      });
    },
    cancel() {
      streams.delete(id);
      window.hearthscale.platform.streamAbort(id);
    },
  });
}

const transport: Transport = {
  request: (method, path, body) => window.hearthscale.platform.request(method, path, body),
  upload: (path, bytes, mediaType) => window.hearthscale.platform.upload(path, bytes, mediaType),
  async stream(method, path, body, signal) {
    const id = crypto.randomUUID();
    const readable = stream(id);
    const opened = await window.hearthscale.platform.streamOpen(id, method, path, body);
    if ('refused' in opened) {
      streams.delete(id);
      throw new ClientError(
        opened.refused.code as ErrorCode,
        opened.refused.message,
        opened.refused.status,
        {},
      );
    }
    signal.addEventListener('abort', () => void readable.cancel().catch(() => {}), { once: true });
    return readable;
  },
};

export const client = connect({ transport });
