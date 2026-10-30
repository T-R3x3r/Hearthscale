/**
 * A Blob's bytes from this page to the main process: a port the page posts
 * to itself with a head the main process reads, which the preload hands
 * on, and a part of the Blob each time the main process asks for one,
 * until it ends with a message of its own.
 */
import type { PortNext, PortPart } from '../../main/ports.ts';

/** Sends a Blob over a port under `head`, whose `type` names the main
 *  process's channel; answers the message the main process ends with. */
export function sendOver<End extends object>(
  head: { type: string } & Record<string, unknown>,
  body: Blob,
): Promise<End> {
  const { port1, port2 } = new MessageChannel();
  const reader = body.stream().getReader();
  const send = (part: PortPart) => port1.postMessage(part);
  return new Promise((resolve) => {
    port1.onmessage = ({ data }: MessageEvent<PortNext | End>) => {
      if ('next' in data) {
        reader.read().then(
          (read) => send(read.done ? { done: true } : { chunk: read.value }),
          (e: unknown) => send({ error: e instanceof Error ? e.message : String(e) }),
        );
        return;
      }
      port1.close();
      void reader.cancel();
      resolve(data);
    };
    window.postMessage(head, '*', [port2]);
  });
}
