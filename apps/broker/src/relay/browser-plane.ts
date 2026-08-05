import { createMessage, parseMessage, serializeMessage, type Message } from '@hearthscale/protocol';
import type { Logger } from '../logger.js';
import { CLOSE, toText, type PlaneSocket } from '../ws/socket.js';
import type { InferenceRouter, InferenceSink } from './router.js';
import type { UserQuota } from './quota.js';

export interface BrowserPlaneOptions {
  router: InferenceRouter;
  logger: Logger;
  quota: UserQuota;
  /** Re-checks that a session is still valid; see `handleConnection`. */
  revalidateSession: (token: string) => Promise<boolean>;
  sessionRecheckIntervalMs: number;
}

export interface BrowserSession {
  userId: string;
  /** The session token this socket authenticated with, for re-validation. */
  token: string;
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
  readonly #quota: UserQuota;
  readonly #revalidateSession: (token: string) => Promise<boolean>;
  readonly #sessionRecheckIntervalMs: number;

  constructor(options: BrowserPlaneOptions) {
    this.#router = options.router;
    this.#log = options.logger.child({ component: 'browser-plane' });
    this.#quota = options.quota;
    this.#revalidateSession = options.revalidateSession;
    this.#sessionRecheckIntervalMs = options.sessionRecheckIntervalMs;
  }

  /**
   * Returns false when the account already holds too many relay sockets, in
   * which case the caller must refuse the upgrade — the quota slot is claimed
   * here and released when the socket closes.
   */
  tryAcquireConnection(userId: string): boolean {
    return this.#quota.tryAcquireConnection(userId);
  }

  handleConnection(socket: PlaneSocket, session: BrowserSession): void {
    // The cookie was checked at upgrade, but a socket can live for hours and
    // signing out must not leave it authorised. Re-check periodically and drop
    // the socket once the session is gone.
    const recheck = setInterval(() => {
      void this.#revalidateSession(session.token)
        .then((valid) => {
          if (valid) return;
          this.#log.info(
            { userId: session.userId },
            'closing relay socket: session no longer valid',
          );
          socket.close(CLOSE.UNAUTHORIZED, 'session expired or revoked');
        })
        .catch((err: unknown) => {
          // A database blip must not log everyone out; the next tick retries.
          this.#log.warn({ err, userId: session.userId }, 'session re-validation failed');
        });
    }, this.#sessionRecheckIntervalMs);
    recheck.unref?.();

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
      onPart: (part) => send(createMessage('inference.part', part)),
      onAsk: (ask) => send(createMessage('inference.ask', ask)),
      onCompacted: (compacted) => send(createMessage('inference.compacted', compacted)),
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

      if (message.type === 'chat.cancel') {
        const { requestId } = message.payload;
        // A no-op result is unremarkable: the user hit stop just as the answer
        // landed. It is also what an attempt to cancel someone else's request
        // looks like, which is the point.
        const cancelled = this.#router.cancelOwned(requestId, session.userId);
        this.#log.debug({ userId: session.userId, requestId, cancelled }, 'chat.cancel');
        return;
      }

      if (message.type === 'chat.answer') {
        // Same no-op semantics as cancel: a card clicked just as the turn
        // ended, or a foreign request, both drop silently.
        const answered = this.#router.answerOwned(session.userId, message.payload);
        this.#log.debug(
          { userId: session.userId, requestId: message.payload.requestId, answered },
          'chat.answer',
        );
        return;
      }

      if (message.type !== 'chat.send') {
        this.#log.warn(
          { userId: session.userId, type: message.type },
          'ignoring unexpected browser message',
        );
        return;
      }

      const { requestId, deviceId, model, messages, params, agent } = message.payload;
      void this.#router
        .dispatch(
          {
            requestId,
            userId: session.userId,
            deviceId,
            model,
            messages,
            ...(params ? { params } : {}),
            ...(agent ? { agent } : {}),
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
      clearInterval(recheck);
      this.#quota.releaseConnection(session.userId);
      // Nobody is listening any more — stop the device generating.
      this.#router.cancelAllFrom(socket);
    });

    socket.on('error', (err: Error) => {
      this.#log.warn({ err, userId: session.userId }, 'browser socket error');
    });
  }
}
