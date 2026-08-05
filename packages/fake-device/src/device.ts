import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import {
  createMessage,
  parseMessage,
  serializeMessage,
  type AgentFolder,
  type AgentSkill,
  type McpServerStatus,
  type ChatAnswer,
  type HardwareInfo,
  type InstalledModel,
  type Message,
} from '@hearthscale/protocol';
import { loremResponder, type Responder, type RespondItem } from './responder.js';

export const DEFAULT_HARDWARE: HardwareInfo = {
  platform: 'macos',
  chip: 'Apple M4',
  memoryBytes: 34_359_738_368,
};

export const DEFAULT_MODELS: InstalledModel[] = [
  {
    id: 'qwen3-8b-q4_k_m',
    name: 'Qwen3 8B',
    toolSupport: 'native',
    contextLength: 32_768,
    sizeBytes: 5_030_000_000,
  },
];

export interface FakeDeviceOptions {
  /** Broker WebSocket URL, e.g. `ws://127.0.0.1:8080/ws/device`. */
  url: string;
  deviceToken: string;
  deviceName?: string;
  hardware?: HardwareInfo;
  models?: InstalledModel[];
  agentFolders?: AgentFolder[];
  mcpServers?: McpServerStatus[];
  agentSkills?: AgentSkill[];
  agentMemoryNotes?: number;
  /** Emission rate; 0 streams every token immediately (tests). */
  tokensPerSecond?: number;
  heartbeatIntervalMs?: number;
  responder?: Responder;
  onLog?: (event: string, detail?: unknown) => void;
}

/**
 * A device that speaks the full device side of the wire protocol without any
 * inference: it pairs, reports plausible hardware and models, and answers
 * requests with paced token streams.
 *
 * This is the key derisking move in the build order — the broker and web app
 * reach demo quality without waiting on the Rust client — and it stays on
 * afterwards as the integration-test fixture.
 */
export class FakeDevice {
  readonly #options: Required<Omit<FakeDeviceOptions, 'deviceName' | 'onLog'>> &
    Pick<FakeDeviceOptions, 'deviceName' | 'onLog'>;
  #socket: WebSocket | null = null;
  #heartbeat: ReturnType<typeof setInterval> | null = null;
  /** requestId → cancellation flag for streams currently being emitted. */
  readonly #active = new Map<string, { cancelled: boolean }>();
  /** askId → resolver waiting for the user's chat.answer. */
  readonly #pendingAsks = new Map<string, (answer: ChatAnswer) => void>();

  constructor(options: FakeDeviceOptions) {
    this.#options = {
      url: options.url,
      deviceToken: options.deviceToken,
      hardware: options.hardware ?? DEFAULT_HARDWARE,
      models: options.models ?? DEFAULT_MODELS,
      agentFolders: options.agentFolders ?? [],
      mcpServers: options.mcpServers ?? [],
      agentSkills: options.agentSkills ?? [],
      agentMemoryNotes: options.agentMemoryNotes ?? 0,
      tokensPerSecond: options.tokensPerSecond ?? 25,
      heartbeatIntervalMs: options.heartbeatIntervalMs ?? 10_000,
      responder: options.responder ?? loremResponder(),
      ...(options.deviceName !== undefined ? { deviceName: options.deviceName } : {}),
      ...(options.onLog !== undefined ? { onLog: options.onLog } : {}),
    };
  }

  get activeRequestCount(): number {
    return this.#active.size;
  }

  /** Resolves once the socket is open and `device.hello` has been sent. */
  async connect(): Promise<void> {
    const socket = new WebSocket(this.#options.url);
    this.#socket = socket;

    await new Promise<void>((resolve, reject) => {
      const onOpen = () => {
        socket.off('error', onError);
        resolve();
      };
      const onError = (err: Error) => {
        socket.off('open', onOpen);
        reject(err);
      };
      socket.once('open', onOpen);
      socket.once('error', onError);
    });

    this.#send(
      createMessage('device.hello', {
        deviceToken: this.#options.deviceToken,
        ...(this.#options.deviceName !== undefined ? { deviceName: this.#options.deviceName } : {}),
        hardware: this.#options.hardware,
        models: this.#options.models,
        agentFolders: this.#options.agentFolders,
        mcpServers: this.#options.mcpServers,
        agentSkills: this.#options.agentSkills,
        agentMemoryNotes: this.#options.agentMemoryNotes,
      }),
    );

    socket.on('message', (data) => this.#onMessage(String(data)));
    socket.on('close', (code, reason) => {
      this.#stopHeartbeat();
      this.#log('closed', { code, reason: reason.toString() });
    });

    this.#startHeartbeat();
    this.#log('connected');
  }

  async close(): Promise<void> {
    this.#stopHeartbeat();
    for (const state of this.#active.values()) state.cancelled = true;

    const socket = this.#socket;
    if (!socket) return;
    this.#socket = null;
    if (socket.readyState === WebSocket.CLOSED) return;

    await new Promise<void>((resolve) => {
      socket.once('close', () => resolve());
      socket.close(1000, 'client shutting down');
      // Don't hang a test suite on a broker that never sends the close frame.
      setTimeout(() => {
        socket.terminate();
        resolve();
      }, 1_000).unref?.();
    });
  }

  #onMessage(raw: string): void {
    const parsed = parseMessage(raw);
    if (!parsed.ok) {
      this.#log('rejected-message', parsed.error);
      return;
    }
    const message = parsed.message;

    if (message.type === 'inference.request') {
      void this.#respond(message);
      return;
    }
    if (message.type === 'inference.cancel') {
      const state = this.#active.get(message.payload.requestId);
      if (state) state.cancelled = true;
      this.#log('cancel', { requestId: message.payload.requestId });
      return;
    }
    if (message.type === 'chat.answer') {
      const resolve = this.#pendingAsks.get(message.payload.askId);
      if (resolve) {
        this.#pendingAsks.delete(message.payload.askId);
        resolve(message.payload);
      }
      this.#log('answer', { askId: message.payload.askId, allow: message.payload.allow });
      return;
    }
    this.#log('ignored-message', { type: message.type });
  }

  async #respond(request: Message<'inference.request'>): Promise<void> {
    const { requestId, model, messages, agent } = request.payload;

    // A real device answers this way too, and the web app needs the path
    // exercised — it's the most likely error a user actually hits.
    if (!this.#options.models.some((m) => m.id === model)) {
      this.#send(
        createMessage('inference.error', {
          requestId,
          code: 'MODEL_NOT_LOADED',
          message: `model ${model} is not installed on this device`,
        }),
      );
      return;
    }

    const state = { cancelled: false };
    this.#active.set(requestId, state);
    this.#log('request', { requestId, model });

    try {
      const items = await this.#options.responder({
        model,
        messages,
        installedModels: this.#options.models,
        agent,
      });
      const delayMs = this.#options.tokensPerSecond > 0 ? 1000 / this.#options.tokensPerSecond : 0;

      // Recursive because an ask's answer picks a branch of further items;
      // one level in practice, but the shape allows nesting.
      let emitted = 0;
      const emitItems = async (list: RespondItem[]): Promise<void> => {
        for (const item of list) {
          if (state.cancelled) return;
          if (delayMs > 0) await sleep(delayMs);
          // The cancel may have landed while we slept.
          if (state.cancelled) return;
          if (this.#socket?.readyState !== WebSocket.OPEN) return;
          if (typeof item === 'string') {
            this.#send(createMessage('inference.chunk', { requestId, delta: item }));
            emitted += 1;
          } else if ('part' in item) {
            this.#send(createMessage('inference.part', { requestId, ...item.part }));
          } else {
            const askId = randomUUID();
            const answer = new Promise<ChatAnswer>((resolve) => {
              this.#pendingAsks.set(askId, resolve);
            });
            this.#send(createMessage('inference.ask', { requestId, askId, ...item.ask }));
            const received = await answer;
            await emitItems(received.allow ? item.onAllow : item.onDeny);
          }
        }
      };
      await emitItems(items);

      this.#send(
        createMessage('inference.done', {
          requestId,
          finishReason: state.cancelled ? 'cancelled' : 'stop',
          usage: {
            promptTokens: messages.reduce((sum, m) => sum + estimateTokens(m.content), 0),
            completionTokens: emitted,
          },
        }),
      );
    } catch (err) {
      this.#send(
        createMessage('inference.error', {
          requestId,
          code: 'INTERNAL',
          message: err instanceof Error ? err.message : 'responder failed',
        }),
      );
    } finally {
      this.#active.delete(requestId);
    }
  }

  #send(message: Message): void {
    if (this.#socket?.readyState !== WebSocket.OPEN) return;
    this.#socket.send(serializeMessage(message));
  }

  #startHeartbeat(): void {
    this.#stopHeartbeat();
    this.#heartbeat = setInterval(() => {
      this.#send(
        createMessage('device.heartbeat', {
          activeRequests: this.#active.size,
          memoryUsedBytes: 9_000_000_000,
        }),
      );
    }, this.#options.heartbeatIntervalMs);
    this.#heartbeat.unref?.();
  }

  #stopHeartbeat(): void {
    if (!this.#heartbeat) return;
    clearInterval(this.#heartbeat);
    this.#heartbeat = null;
  }

  #log(event: string, detail?: unknown): void {
    this.#options.onLog?.(event, detail);
  }
}

/**
 * Token pacing. Not unref'd — a half-emitted response must finish rather than
 * be abandoned if the loop happens to be otherwise idle. `close()` cancels
 * every active stream, so this can't hold the process open.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Rough enough for a fixture — usage numbers just need to be plausible. */
function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}
