import type {
  AgentOptions,
  ChatMessage,
  InferenceParams,
  Message,
  WireErrorCode,
} from '@hearthscale/protocol';
import { createMessage } from '@hearthscale/protocol';
import type { Logger } from '../logger.js';
import type { DeviceRegistry } from '../devices/registry.js';
import type { Store } from '../store/index.js';
import type { UserQuota } from './quota.js';

type ChunkPayload = Message<'inference.chunk'>['payload'];
type PartPayload = Message<'inference.part'>['payload'];
type AskPayload = Message<'inference.ask'>['payload'];
type CompactedPayload = Message<'inference.compacted'>['payload'];
type AnswerPayload = Message<'chat.answer'>['payload'];
type DonePayload = Message<'inference.done'>['payload'];
type ErrorPayload = Message<'inference.error'>['payload'];

/**
 * Where a relayed stream is delivered. The browser WebSocket implements this
 * today; the post-MVP OpenAI-compatible endpoint at `api.hearthscale.com/v1`
 * implements it over HTTP/SSE. Nothing below this line knows which it is —
 * that decoupling is the point (see plan `02-broker.md`).
 */
export interface InferenceSink {
  onChunk(chunk: ChunkPayload): void;
  onPart(part: PartPayload): void;
  onAsk(ask: AskPayload): void;
  /** A summary the browser must persist so it stops sending what it covers. */
  onCompacted(compacted: CompactedPayload): void;
  onDone(done: DonePayload): void;
  onError(error: ErrorPayload): void;
}

export interface InferenceRequestInput {
  /** Minted by the caller and reused verbatim all the way through the relay. */
  requestId: string;
  /** Account the request is made on behalf of; must own the target device. */
  userId: string;
  deviceId: string;
  model: string;
  messages: ChatMessage[];
  params?: InferenceParams;
  agent?: AgentOptions;
}

export interface RouterOptions {
  registry: DeviceRegistry;
  store: Store;
  logger: Logger;
  /**
   * Idle deadline, not an absolute one: it re-arms on every chunk and part,
   * so an agent turn spending minutes in tool calls survives as long as the
   * device keeps talking — while a device that goes silent still fails fast.
   */
  idleTimeoutMs: number;
  quota: UserQuota;
}

interface InFlight {
  requestId: string;
  deviceId: string;
  userId: string;
  sink: InferenceSink;
  /** Identifies the connection that opened the request, for bulk cancel. */
  origin: object;
  timer: ReturnType<typeof setTimeout>;
  startedAt: number;
}

/**
 * Owns the request pipeline: route to a device, stream chunks back, and make
 * sure every request reaches a terminal state exactly once — on success,
 * timeout, device loss, or caller disconnect. Callers never hang.
 */
export class InferenceRouter {
  readonly #registry: DeviceRegistry;
  readonly #store: Store;
  readonly #log: Logger;
  readonly #idleTimeoutMs: number;
  readonly #quota: UserQuota;
  readonly #inFlight = new Map<string, InFlight>();

  constructor(options: RouterOptions) {
    this.#registry = options.registry;
    this.#store = options.store;
    this.#log = options.logger.child({ component: 'relay' });
    this.#idleTimeoutMs = options.idleTimeoutMs;
    this.#quota = options.quota;
  }

  get inFlightCount(): number {
    return this.#inFlight.size;
  }

  /**
   * Send an inference request to a device and stream the answer into `sink`.
   * Resolves once the request is *accepted* (or has already failed) — the
   * stream itself arrives on the sink.
   */
  async dispatch(
    input: InferenceRequestInput,
    sink: InferenceSink,
    origin: object = sink,
  ): Promise<void> {
    if (this.#inFlight.has(input.requestId)) {
      sink.onError(errorPayload(input.requestId, 'INTERNAL', 'duplicate requestId'));
      return;
    }

    const device = await this.#store.getDevice(input.deviceId);
    // A device that isn't yours is indistinguishable from one that doesn't
    // exist — same answer either way, so ownership can't be probed.
    if (!device || device.userId !== input.userId) {
      sink.onError(
        errorPayload(
          input.requestId,
          'UNAUTHORIZED',
          'unknown device or not owned by this account',
        ),
      );
      return;
    }

    if (!this.#registry.isOnline(input.deviceId)) {
      sink.onError(errorPayload(input.requestId, 'DEVICE_OFFLINE', 'device is not connected'));
      return;
    }

    // Claimed only once the request is certain to be registered below, so a
    // rejection above can't leak a slot.
    if (!this.#quota.tryAcquireRequest(input.userId)) {
      this.#log.warn(
        { userId: input.userId, requestId: input.requestId },
        'rejected request: per-user concurrency limit reached',
      );
      sink.onError(
        errorPayload(
          input.requestId,
          'INTERNAL',
          `too many concurrent requests (limit ${this.#quota.maxConcurrentRequests})`,
        ),
      );
      return;
    }

    const entry: InFlight = {
      requestId: input.requestId,
      deviceId: input.deviceId,
      userId: input.userId,
      sink,
      origin,
      startedAt: Date.now(),
      timer: setTimeout(() => this.#onTimeout(input.requestId), this.#idleTimeoutMs),
    };
    entry.timer.unref?.();
    // Registered before the send so a device that answers synchronously (the
    // fake-device harness does) can't have its first chunk dropped.
    this.#inFlight.set(input.requestId, entry);

    const request = createMessage('inference.request', {
      requestId: input.requestId,
      model: input.model,
      messages: input.messages,
      ...(input.params ? { params: input.params } : {}),
      ...(input.agent ? { agent: input.agent } : {}),
    });

    if (!this.#registry.send(input.deviceId, request)) {
      this.#finish(input.requestId);
      sink.onError(errorPayload(input.requestId, 'DEVICE_OFFLINE', 'device disconnected'));
      return;
    }

    this.#log.debug(
      { requestId: input.requestId, deviceId: input.deviceId, model: input.model },
      'dispatched inference request',
    );
  }

  /**
   * Relay a device's stream message. Messages for unknown requests, or for a
   * request belonging to a *different* device, are dropped: a device must not
   * be able to write into another device's stream, and per conformance rule 3
   * anything after a terminal message is ignored.
   */
  handleDeviceMessage(deviceId: string, message: Message): void {
    if (
      message.type !== 'inference.chunk' &&
      message.type !== 'inference.part' &&
      message.type !== 'inference.ask' &&
      message.type !== 'inference.compacted' &&
      message.type !== 'inference.done' &&
      message.type !== 'inference.error'
    ) {
      return;
    }

    const entry = this.#inFlight.get(message.payload.requestId);
    if (!entry || entry.deviceId !== deviceId) {
      this.#log.debug(
        { deviceId, requestId: message.payload.requestId, type: message.type },
        'dropping stream message for unknown or foreign request',
      );
      return;
    }

    if (message.type === 'inference.chunk') {
      this.#touch(entry);
      entry.sink.onChunk(message.payload);
      return;
    }
    if (message.type === 'inference.part') {
      this.#touch(entry);
      entry.sink.onPart(message.payload);
      return;
    }
    if (message.type === 'inference.ask') {
      this.#touch(entry);
      entry.sink.onAsk(message.payload);
      return;
    }
    if (message.type === 'inference.compacted') {
      this.#touch(entry);
      entry.sink.onCompacted(message.payload);
      return;
    }

    this.#finish(entry.requestId);
    if (message.type === 'inference.done') {
      this.#log.debug(
        { requestId: entry.requestId, ms: Date.now() - entry.startedAt },
        'inference complete',
      );
      entry.sink.onDone(message.payload);
    } else {
      entry.sink.onError(message.payload);
    }
  }

  /**
   * Stop a request. `notifySink` is false when the caller has already gone
   * away (browser disconnect) — the device still gets `inference.cancel` so it
   * stops burning GPU on an answer nobody will read.
   */
  cancel(requestId: string, options: { notifySink?: boolean; reason?: string } = {}): void {
    const entry = this.#inFlight.get(requestId);
    if (!entry) return;
    this.#finish(requestId);

    this.#registry.send(entry.deviceId, createMessage('inference.cancel', { requestId }));

    if (options.notifySink) {
      entry.sink.onError(
        errorPayload(requestId, 'CANCELLED', options.reason ?? 'request cancelled'),
      );
    }
  }

  /**
   * Cancel a request on behalf of the account that owns it — the path behind
   * the web app's stop-generation button.
   *
   * The ownership check is the security boundary: `requestId`s travel in
   * payloads and are not secret, so without it any signed-in browser could
   * cancel a stranger's generation by guessing one. Ownership is checked
   * against the *user*, not the socket, so a second tab can stop a generation
   * the first one started.
   *
   * Returns false when there is no such request for this user — including one
   * that just finished, which is a normal race when the user hits stop as the
   * answer lands.
   */
  cancelOwned(requestId: string, userId: string, reason = 'cancelled by user'): boolean {
    const entry = this.#inFlight.get(requestId);
    if (!entry || entry.userId !== userId) return false;
    this.cancel(requestId, { notifySink: true, reason });
    return true;
  }

  /**
   * Forward the user's answer to an ask, on behalf of the account that owns
   * the request. The same security boundary as {@link cancelOwned}: askIds
   * and requestIds travel in payloads and are not secret, so without the
   * ownership check any signed-in browser could answer a stranger's
   * permission prompt — which is a grant. False for unknown or foreign
   * requests, including the normal race where the turn just ended.
   */
  answerOwned(userId: string, answer: AnswerPayload): boolean {
    const entry = this.#inFlight.get(answer.requestId);
    if (!entry || entry.userId !== userId) return false;
    return this.#registry.send(entry.deviceId, createMessage('chat.answer', answer));
  }

  /** Cancel everything opened by one connection — used when it closes. */
  cancelAllFrom(origin: object): void {
    for (const entry of [...this.#inFlight.values()]) {
      if (entry.origin === origin) this.cancel(entry.requestId);
    }
  }

  /**
   * Fail every request routed to a device that just went away. Without this a
   * browser would sit on a half-written answer until the request timeout.
   */
  failDevice(
    deviceId: string,
    code: WireErrorCode = 'DEVICE_OFFLINE',
    message = 'device disconnected',
  ): void {
    for (const entry of [...this.#inFlight.values()]) {
      if (entry.deviceId !== deviceId) continue;
      this.#finish(entry.requestId);
      entry.sink.onError(errorPayload(entry.requestId, code, message));
    }
  }

  /** Fail everything still open — graceful shutdown. */
  failAll(code: WireErrorCode = 'INTERNAL', message = 'broker shutting down'): void {
    for (const entry of [...this.#inFlight.values()]) {
      this.#finish(entry.requestId);
      entry.sink.onError(errorPayload(entry.requestId, code, message));
    }
  }

  /** Every sign of life from the device re-arms the deadline. */
  #touch(entry: InFlight): void {
    clearTimeout(entry.timer);
    entry.timer = setTimeout(() => this.#onTimeout(entry.requestId), this.#idleTimeoutMs);
    entry.timer.unref?.();
  }

  #onTimeout(requestId: string): void {
    const entry = this.#inFlight.get(requestId);
    if (!entry) return;
    this.#finish(requestId);
    this.#log.warn({ requestId, deviceId: entry.deviceId }, 'inference request timed out');
    this.#registry.send(entry.deviceId, createMessage('inference.cancel', { requestId }));
    entry.sink.onError(
      errorPayload(requestId, 'TIMEOUT', `no activity within ${this.#idleTimeoutMs}ms`),
    );
  }

  /**
   * Single place a request leaves the in-flight map, so neither timers nor
   * quota slots can leak however the request ended.
   */
  #finish(requestId: string): void {
    const entry = this.#inFlight.get(requestId);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.#inFlight.delete(requestId);
    this.#quota.releaseRequest(entry.userId);
  }
}

function errorPayload(requestId: string, code: WireErrorCode, message: string): ErrorPayload {
  return { requestId, code, message };
}
