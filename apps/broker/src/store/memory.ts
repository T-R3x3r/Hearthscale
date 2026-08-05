import { randomUUID } from 'node:crypto';
import type {
  DevicePresenceUpdate,
  DeviceRecord,
  NewDevice,
  PairingCodeRecord,
  SessionRecord,
  Store,
} from './types.js';

/**
 * In-process implementation of {@link Store}. It is the development and
 * integration-test backend; production swaps in the Drizzle adapter once
 * `apps/web` owns the schema. Records are copied in and out so callers cannot
 * mutate stored state by holding a reference — the same guarantee a real
 * database gives, and the reason tests written against this keep passing
 * against Postgres.
 */
export class MemoryStore implements Store {
  readonly #devices = new Map<string, DeviceRecord>();
  readonly #pairingCodes = new Map<string, PairingCodeRecord>();
  readonly #sessions = new Map<string, SessionRecord>();

  // --- Devices ---

  async createDevice(device: NewDevice): Promise<DeviceRecord> {
    const record: DeviceRecord = {
      id: randomUUID(),
      userId: device.userId,
      name: device.name,
      tokenHash: device.tokenHash,
      hardware: null,
      models: [],
      agentFolders: [],
      mcpServers: [],
      agentSkills: [],
      agentMemoryNotes: 0,
      online: false,
      lastSeenAt: null,
      createdAt: new Date(),
      revokedAt: null,
    };
    this.#devices.set(record.id, record);
    return clone(record);
  }

  async getDevice(deviceId: string): Promise<DeviceRecord | null> {
    const found = this.#devices.get(deviceId);
    return found ? clone(found) : null;
  }

  async getDeviceByTokenHash(tokenHash: string): Promise<DeviceRecord | null> {
    for (const device of this.#devices.values()) {
      if (device.tokenHash === tokenHash) return clone(device);
    }
    return null;
  }

  async listDevicesByUser(userId: string): Promise<DeviceRecord[]> {
    return [...this.#devices.values()]
      .filter((d) => d.userId === userId)
      .map(clone)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async updateDevicePresence(deviceId: string, presence: DevicePresenceUpdate): Promise<void> {
    const device = this.#devices.get(deviceId);
    if (!device) return;
    device.online = presence.online;
    device.lastSeenAt = presence.lastSeenAt;
    if (presence.hardware !== undefined) device.hardware = presence.hardware;
    if (presence.models !== undefined) device.models = presence.models;
    if (presence.agentFolders !== undefined) device.agentFolders = presence.agentFolders;
    if (presence.mcpServers !== undefined) device.mcpServers = presence.mcpServers;
    if (presence.agentSkills !== undefined) device.agentSkills = presence.agentSkills;
    if (presence.agentMemoryNotes !== undefined)
      device.agentMemoryNotes = presence.agentMemoryNotes;
    if (presence.name !== undefined) device.name = presence.name;
  }

  async markAllDevicesOffline(): Promise<void> {
    for (const device of this.#devices.values()) device.online = false;
  }

  async revokeDevice(deviceId: string, revokedAt: Date): Promise<void> {
    const device = this.#devices.get(deviceId);
    if (!device) return;
    device.revokedAt = revokedAt;
    device.online = false;
  }

  // --- Pairing ---

  async createPairingCode(record: PairingCodeRecord): Promise<void> {
    this.#pairingCodes.set(record.code, clone(record));
  }

  async getPairingCode(code: string): Promise<PairingCodeRecord | null> {
    const found = this.#pairingCodes.get(code);
    return found ? clone(found) : null;
  }

  async updatePairingCode(code: string, patch: Partial<PairingCodeRecord>): Promise<void> {
    const existing = this.#pairingCodes.get(code);
    if (!existing) return;
    this.#pairingCodes.set(code, { ...existing, ...patch });
  }

  async deletePairingCode(code: string): Promise<void> {
    this.#pairingCodes.delete(code);
  }

  // --- Auth ---

  async findSessionByToken(sessionToken: string): Promise<SessionRecord | null> {
    const found = this.#sessions.get(sessionToken);
    // Expiry is filtered here, not just by callers — the Postgres adapter does
    // it in SQL, and the two must not disagree.
    if (!found || found.expiresAt.getTime() <= Date.now()) return null;
    return { ...found };
  }

  // --- Test/dev seeding (not part of the Store port) ---

  /** Stand in for a Better Auth session row until `apps/web` owns them. */
  seedSession(sessionToken: string, session: SessionRecord): void {
    this.#sessions.set(sessionToken, { ...session });
  }
}

function clone<T>(value: T): T {
  return structuredClone(value);
}
