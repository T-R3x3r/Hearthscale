import { createMessage, parseMessage, serializeMessage, type Message } from '@hearthscale/protocol';
import type { Logger } from '../logger.js';
import { toText, type PlaneSocket } from '../ws/socket.js';
import type { InferenceRouter, InferenceSink } from './router.js';

export interface BrowserPlaneOptions {
  router: InferenceRouter;
  logger: Logger;
}

export interface BrowserSession {
  userId: string;
}

/**
 * Browser edge of the relay. The socket arrives already authenticated — the
 * session cookie is checked during the HTTP upgrade, so an unauthenticated
 * browser gets a 401 instead of an open socket it can send on.
 *
 * This class is deliberately thin: it turns socket frames into
 * {@link InferenceRouter} calls and streams the result back verbatim. All the
 * routing, ownership and lifecycle logic lives in the router, which is what
 * lets the post-MVP OpenAI-compatible endpoint reuse the pipeline with an
 * HTTP/SSE entry point of the same shape.
 */
export class BrowserPlane {
  readonly #router: InferenceRouter;
  readonly #log: Logger;

  constructor(options: BrowserPlaneOptions) {
    this.#router = options.router;
    this.#log = options.logger.child({ component: 'browser-plane' });
  }

  handleConnection(socket: PlaneSocket, session: BrowserSession): void {
    const send = (message: Message) => {
      try {
        socket.send(serializeMessage(message));
      } catch (err) {
        this.#log.warn({ err, userId: session.userId }, 'failed to write to browser socket');
      }
    };

    // The spec requires stream messages be relayed unchanged, so the sink
    // re-wraps the device's own payloads rather than rebuilding them.
    const sink: InferenceSink = {
      onChunk: (chunk) => send(createMessage('inference.chunk', chunk)),
      onDone: (done) => send(createMessage('inference.done', done)),
      onError: (error) => send(createMessage('inference.error', error)),
    };

    socket.on('message', (data: unknown) => {
      const parsed = parseMessage(toText(data));
      if (!parsed.ok) {
        this.#log.warn({ userId: session.userId, error: parsed.error }, 'rejected browser message');
        return;
      }

      const message = parsed.message;
      if (message.type !== 'chat.send') {
        this.#log.warn(
          { userId: session.userId, type: message.type },
          'ignoring unexpected browser message',
        );
        return;
      }

      const { requestId, deviceId, model, messages, params } = message.payload;
      void this.#router
        .dispatch(
          {
            requestId,
            userId: session.userId,
            deviceId,
            model,
            messages,
            ...(params ? { params } : {}),
          },
          sink,
          // Keyed on the socket so closing the tab cancels exactly this
          // browser's requests, not another tab's.
          socket,
        )
        .catch((err: unknown) => {
          this.#log.error({ err, requestId }, 'dispatch failed');
          sink.onError({ requestId, code: 'INTERNAL', message: 'internal error' });
        });
    });

    socket.on('close', () => {
      // Nobody is listening any more — stop the device generating.
      this.#router.cancelAllFrom(socket);
    });

    socket.on('error', (err: Error) => {
      this.#log.warn({ err, userId: session.userId }, 'browser socket error');
    });
  }
}
