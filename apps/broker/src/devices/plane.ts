import { parseMessage, type Message } from '@hearthscale/protocol';
import type { Logger } from '../logger.js';
import type { Store } from '../store/index.js';
import type { InferenceRouter } from '../relay/router.js';
import { CLOSE, toText, type PlaneSocket } from '../ws/socket.js';
import { hashToken } from '../tokens.js';
import type { DeviceRegistry } from './registry.js';

export interface DevicePlaneOptions {
  registry: DeviceRegistry;
  store: Store;
  router: InferenceRouter;
  logger: Logger;
  helloTimeoutMs: number;
}

interface ConnectionState {
  socket: PlaneSocket;
  deviceId: string | null;
  closed: boolean;
  clearHelloTimer: () => void;
}

/**
 * Device edge of the wire protocol. Devices dial *out* to here and hold the
 * socket open — that outbound direction is what removes port forwarding and
 * firewall config from the user's problem.
 *
 * The socket is unauthenticated until `device.hello` arrives with a valid
 * token, so nothing but that first message is acted on before then.
 */
export class DevicePlane {
  readonly #registry: DeviceRegistry;
  readonly #store: Store;
  readonly #router: InferenceRouter;
  readonly #log: Logger;
  readonly #helloTimeoutMs: number;

  constructor(options: DevicePlaneOptions) {
    this.#registry = options.registry;
    this.#store = options.store;
    this.#router = options.router;
    this.#log = options.logger.child({ component: 'device-plane' });
    this.#helloTimeoutMs = options.helloTimeoutMs;
  }

  handleConnection(socket: PlaneSocket): void {
    // An anonymous socket that never says hello is a resource leak (and a
    // trivial way to exhaust the server), so it gets a short deadline.
    let helloTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      helloTimer = null;
      this.#log.warn('closing device socket: no device.hello before deadline');
      socket.close(CLOSE.HELLO_TIMEOUT, 'expected device.hello');
    }, this.#helloTimeoutMs);
    helloTimer.unref?.();

    const state: ConnectionState = {
      socket,
      deviceId: null,
      closed: false,
      clearHelloTimer: () => {
        if (helloTimer) clearTimeout(helloTimer);
        helloTimer = null;
      },
    };

    // Handling `device.hello` needs a database read, so messages are processed
    // through a serial chain: without it a heartbeat arriving right behind the
    // hello would be judged against a not-yet-authenticated connection.
    let queue: Promise<void> = Promise.resolve();

    socket.on('message', (data: unknown) => {
      queue = queue.then(() =>
        this.#handleMessage(state, data).catch((err: unknown) => {
          this.#log.error({ err, deviceId: state.deviceId }, 'device message handler failed');
        }),
      );
    });

    socket.on('close', () => {
      state.closed = true;
      state.clearHelloTimer();
      if (state.deviceId) this.#registry.unregister(state.deviceId, 'closed', socket);
    });

    socket.on('error', (err: Error) => {
      this.#log.warn({ err, deviceId: state.deviceId }, 'device socket error');
    });
  }

  async #handleMessage(state: ConnectionState, data: unknown): Promise<void> {
    if (state.closed) return;

    const parsed = parseMessage(toText(data));
    if (!parsed.ok) {
      // Conformance rule 1: never crash, never close on bad input — an old
      // client talking to a new broker must stay connected.
      this.#log.warn({ deviceId: state.deviceId, error: parsed.error }, 'rejected device message');
      return;
    }
    const message = parsed.message;

    if (state.deviceId === null) {
      if (message.type !== 'device.hello') {
        this.#log.warn({ type: message.type }, 'device sent a message before device.hello');
        state.socket.close(CLOSE.PROTOCOL_VIOLATION, 'device.hello must be first');
        return;
      }
      state.clearHelloTimer();
      state.deviceId = await this.#onHello(state, message.payload);
      return;
    }

    const deviceId = state.deviceId;
    switch (message.type) {
      case 'device.heartbeat':
        this.#registry.recordHeartbeat(deviceId, message.payload.activeRequests);
        await this.#store
          .updateDevicePresence(deviceId, { online: true, lastSeenAt: new Date() })
          .catch((err: unknown) => this.#log.error({ err, deviceId }, 'presence mirror failed'));
        break;
      case 'inference.chunk':
      case 'inference.part':
      case 'inference.ask':
      case 'inference.compacted':
      case 'inference.done':
      case 'inference.error':
        this.#router.handleDeviceMessage(deviceId, message);
        break;
      case 'device.hello':
        this.#log.warn({ deviceId }, 'ignoring duplicate device.hello');
        break;
      default:
        // Broker → device types (inference.request/cancel) and browser types
        // arriving from a device are protocol violations, but harmless.
        this.#log.warn(
          { deviceId, type: message.type },
          'ignoring message sent in wrong direction',
        );
    }
  }

  /** Authenticate the token, then publish the device as online. */
  async #onHello(
    state: ConnectionState,
    payload: Message<'device.hello'>['payload'],
  ): Promise<string | null> {
    let device;
    try {
      device = await this.#store.getDeviceByTokenHash(hashToken(payload.deviceToken));
    } catch (err) {
      this.#log.error({ err }, 'device token lookup failed');
      state.socket.close(CLOSE.UNAUTHORIZED, 'internal error');
      return null;
    }

    if (!device) {
      this.#log.warn('rejected device: unknown token');
      state.socket.close(CLOSE.UNAUTHORIZED, 'invalid device token');
      return null;
    }

    // Revocation is enforced here because this lookup already happened — the
    // check is free, and it is what makes "remove device" durable even if the
    // web app's disconnect call never reached us.
    if (device.revokedAt) {
      this.#log.warn(
        { deviceId: device.id, revokedAt: device.revokedAt },
        'rejected device: token revoked',
      );
      state.socket.close(CLOSE.UNAUTHORIZED, 'device token revoked');
      return null;
    }

    // The socket may have closed while the lookup was in flight; registering
    // now would publish a device that is already gone.
    if (state.closed) return null;

    this.#registry.register({
      deviceId: device.id,
      userId: device.userId,
      link: state.socket,
      name: payload.deviceName ?? device.name,
      hardware: payload.hardware,
      models: payload.models,
      agentFolders: payload.agentFolders,
      mcpServers: payload.mcpServers,
      agentSkills: payload.agentSkills,
      agentMemoryNotes: payload.agentMemoryNotes,
    });

    this.#log.info(
      {
        deviceId: device.id,
        userId: device.userId,
        platform: payload.hardware.platform,
        models: payload.models.length,
      },
      'device online',
    );
    return device.id;
  }
}
