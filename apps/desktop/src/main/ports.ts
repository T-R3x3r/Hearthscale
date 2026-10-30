/**
 * A Blob's bytes from a page to this process, over a message port the
 * page posts to itself and its preload hands on: this side asks for one
 * part at a time, so a body of any size passes without being held whole,
 * and ends with a message of its own once it has what it needs.
 */
import type { MessagePortMain } from 'electron';

/** What this side asks over the port: the next part. */
export type PortNext = { next: true };

/** What the page sends over the port: a part, the end, or what stopped it
 *  reading its bytes. */
export type PortPart = { chunk: Uint8Array } | { done: true } | { error: string };

/** The bytes the page sends over a port, read a part at a time as they are
 *  pulled. */
export function partsOver(port: MessagePortMain): ReadableStream<Uint8Array> {
  const waiting: ((part: PortPart) => void)[] = [];
  port.on('message', ({ data }) => waiting.shift()?.(data as PortPart));
  port.start();
  return new ReadableStream<Uint8Array>({
    pull: async (controller) => {
      const part = await new Promise<PortPart>((resolve) => {
        waiting.push(resolve);
        port.postMessage({ next: true } satisfies PortNext);
      });
      if ('chunk' in part) controller.enqueue(part.chunk);
      else if ('done' in part) controller.close();
      else controller.error(new Error(part.error));
    },
  });
}
