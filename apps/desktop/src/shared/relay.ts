/**
 * A client transport over the main process's relay, which holds the
 * token: a request or an upload answered whole, and a streamed answer
 * that arrives as frames under an id the page picks. The shell's renderer
 * and a realm's preload each build one over their own way to main.
 */
import { ClientError, type Answer, type ErrorCode, type Transport } from '@hearthscale/client';
import type { StreamFrame, StreamOpened } from '../main/daemon.ts';

/** How one page reaches the relay. */
interface Relay {
  request(method: string, path: string, body?: unknown): Promise<Answer>;
  upload(path: string, bytes: Uint8Array, mediaType: string): Promise<Answer>;
  streamOpen(id: string, method: string, path: string, body?: unknown): Promise<StreamOpened>;
  streamAbort(id: string): void;
  onStream(fn: (id: string, frame: StreamFrame) => void): () => void;
}

/** A streamed answer with the media type the daemon gave it. */
interface Opened {
  mediaType: string | undefined;
  body: ReadableStream<Uint8Array>;
}

interface RelayTransport extends Transport {
  open(method: string, path: string, body: unknown, signal: AbortSignal): Promise<Opened>;
}

export function relayTransport(relay: Relay): RelayTransport {
  const streams = new Map<
    string,
    { push(chunk: Uint8Array): void; end(): void; fail(reason: string): void }
  >();
  relay.onStream((id, frame) => {
    const held = streams.get(id);
    if (!held) return;
    if ('chunk' in frame) held.push(frame.chunk);
    else if ('end' in frame) held.end();
    else held.fail(frame.error);
  });

  const open = async (
    method: string,
    path: string,
    body: unknown,
    signal: AbortSignal,
  ): Promise<Opened> => {
    const id = crypto.randomUUID();
    const readable = new ReadableStream<Uint8Array>({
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
        relay.streamAbort(id);
      },
    });
    const opened = await relay.streamOpen(id, method, path, body);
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
    return { mediaType: opened.mediaType, body: readable };
  };

  return {
    request: (method, path, body) => relay.request(method, path, body),
    upload: (path, bytes, mediaType) => relay.upload(path, bytes, mediaType),
    stream: async (method, path, body, signal) => (await open(method, path, body, signal)).body,
    open,
  };
}
