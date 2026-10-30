/**
 * A client transport over the main process's relay, which holds the
 * token: a request answered whole, an upload whose bytes stream to the
 * main process over a port, and a streamed answer that arrives as frames
 * under an id the page picks, which the shell's renderer builds over its
 * way to main.
 */
import { ClientError, type Answer, type ErrorCode, type Transport } from '@hearthscale/client';
import type { StreamFrame, StreamOpened, UploadEnd } from '../../main/daemon.ts';
import { sendOver } from './ports.ts';

/** How one page reaches the relay. */
interface Relay {
  request(method: string, path: string, body?: unknown): Promise<Answer>;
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

/** One upload, sent once more where the main process found the window's
 *  attachment refused and registered it again. */
async function uploadOver(path: string, body: Blob, mediaType: string): Promise<Answer> {
  const head = { type: 'hs:platform:upload', path, mediaType, size: body.size };
  const first = await sendOver<UploadEnd>(head, body);
  if ('answer' in first) return first.answer;
  const again = await sendOver<UploadEnd>(head, body);
  return 'answer' in again ? again.answer : again.retry;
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
    const abort = () => void readable.cancel().catch(() => {});
    const readable = new ReadableStream<Uint8Array>({
      start(controller) {
        streams.set(id, {
          push: (chunk) => controller.enqueue(chunk),
          end: () => {
            streams.delete(id);
            signal.removeEventListener('abort', abort);
            controller.close();
          },
          fail: (reason) => {
            streams.delete(id);
            signal.removeEventListener('abort', abort);
            controller.error(new Error(reason));
          },
        });
      },
      cancel() {
        streams.delete(id);
        signal.removeEventListener('abort', abort);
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
    // The signal may have aborted while the stream opened.
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
    return { mediaType: opened.mediaType, body: readable };
  };

  return {
    request: (method, path, body) => relay.request(method, path, body),
    upload: (path, body, mediaType) => uploadOver(path, body, mediaType),
    stream: async (method, path, body, signal) => (await open(method, path, body, signal)).body,
    open,
  };
}
