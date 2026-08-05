import type {
  AgentFolder,
  AgentSkill,
  HardwareInfo,
  InstalledModel,
  McpServerStatus,
  Message,
} from '@hearthscale/protocol';
import { serializeMessage } from '@hearthscale/protocol';

/**
 * The transport a connected device is reachable on. Narrow on purpose: the
 * registry never touches the `ws` API, so it can be driven by a plain fake in
 * tests and by any future transport without changes.
 */
export interface DeviceLink {
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface ConnectedDevice {
  deviceId: string;
  userId: string;
  link: DeviceLink;
  /** Name the device reported on `device.hello`, if any. */
  name: string | null;
  hardware: HardwareInfo;
  models: InstalledModel[];
  agentFolders: AgentFolder[];
  mcpServers: McpServerStatus[];
  agentSkills: AgentSkill[];
  agentMemoryNotes: number;
  connectedAt: Date;
  lastHeartbeatAt: Date;
  activeRequests: number;
}

export type DisconnectReason = 'replaced' | 'closed' | 'heartbeat-timeout' | 'shutdown' | 'revoked';

export interface RegistryOptions {
  heartbeatTimeoutMs: number;
  /** How often to sweep for dead devices. Defaults to a third of the timeout. */
  sweepIntervalMs?: number;
  onOnline?: (device: ConnectedDevice) => void;
  onOffline?: (device: ConnectedDevice, reason: DisconnectReason) => void;
}

/**
 * Live presence map: deviceId → socket, hardware, installed models, liveness.
 *
 * Single-instance and in-memory, which is the accepted MVP constraint (no
 * Redis). Postgres holds a *mirror* of this for the dashboard; this map is the
 * source of truth for routing while the process is up.
 */
export class DeviceRegistry {
  readonly #devices = new Map<string, ConnectedDevice>();
  #options: RegistryOptions;
  #sweeper: ReturnType<typeof setInterval> | null = null;

  constructor(options: RegistryOptions) {
    this.#options = options;
  }

  /**
   * Attach presence listeners after construction. The mirror needs the router,
   * which needs the registry — so the cycle is broken here rather than by
   * making any of the three reach for a global.
   */
  setListeners(listeners: Pick<RegistryOptions, 'onOnline' | 'onOffline'>): void {
    this.#options = { ...this.#options, ...listeners };
  }

  /**
   * Attach a device. A second connection for the same device wins and the
   * previous socket is closed — a client that reconnects after a network blip
   * must not be shut out by its own half-dead socket.
   */
  register(
    device: Omit<ConnectedDevice, 'connectedAt' | 'lastHeartbeatAt' | 'activeRequests'>,
  ): void {
    const existing = this.#devices.get(device.deviceId);
    if (existing) {
      this.#devices.delete(device.deviceId);
      this.#options.onOffline?.(existing, 'replaced');
      existing.link.close(4000, 'replaced by a newer connection');
    }

    const now = new Date();
    const connected: ConnectedDevice = {
      ...device,
      connectedAt: now,
      lastHeartbeatAt: now,
      activeRequests: 0,
    };
    this.#devices.set(device.deviceId, connected);
    this.#options.onOnline?.(connected);
  }

  /**
   * Detach a device. `link` guards against a late close event from a replaced
   * socket evicting the connection that superseded it.
   */
  unregister(deviceId: string, reason: DisconnectReason, link?: DeviceLink): void {
    const existing = this.#devices.get(deviceId);
    if (!existing) return;
    if (link && existing.link !== link) return;
    this.#devices.delete(deviceId);
    this.#options.onOffline?.(existing, reason);
  }

  get(deviceId: string): ConnectedDevice | undefined {
    return this.#devices.get(deviceId);
  }

  isOnline(deviceId: string): boolean {
    return this.#devices.has(deviceId);
  }

  list(): ConnectedDevice[] {
    return [...this.#devices.values()];
  }

  get size(): number {
    return this.#devices.size;
  }

  /** Returns false if the device is not connected, so callers can fail fast. */
  send(deviceId: string, message: Message): boolean {
    const device = this.#devices.get(deviceId);
    if (!device) return false;
    device.link.send(serializeMessage(message));
    return true;
  }

  recordHeartbeat(deviceId: string, activeRequests: number): void {
    const device = this.#devices.get(deviceId);
    if (!device) return;
    device.lastHeartbeatAt = new Date();
    device.activeRequests = activeRequests;
  }

  /** Devices report their model list on `device.hello`; this keeps it fresh. */
  updateModels(deviceId: string, models: InstalledModel[]): void {
    const device = this.#devices.get(deviceId);
    if (!device) return;
    device.models = models;
  }

  startSweeping(): void {
    if (this.#sweeper) return;
    const interval =
      this.#options.sweepIntervalMs ??
      Math.max(1_000, Math.floor(this.#options.heartbeatTimeoutMs / 3));
    this.#sweeper = setInterval(() => this.sweep(), interval);
    // Never hold the process open just to check for dead devices.
    this.#sweeper.unref?.();
  }

  stopSweeping(): void {
    if (!this.#sweeper) return;
    clearInterval(this.#sweeper);
    this.#sweeper = null;
  }

  /** Drop devices that have gone quiet past the heartbeat timeout. */
  sweep(now: number = Date.now()): void {
    for (const device of [...this.#devices.values()]) {
      if (now - device.lastHeartbeatAt.getTime() <= this.#options.heartbeatTimeoutMs) continue;
      this.unregister(device.deviceId, 'heartbeat-timeout');
      device.link.close(4001, 'heartbeat timeout');
    }
  }

  /** Close every device socket — used by graceful shutdown. */
  closeAll(): void {
    for (const device of [...this.#devices.values()]) {
      this.unregister(device.deviceId, 'shutdown');
      device.link.close(1001, 'broker shutting down');
    }
  }
}
