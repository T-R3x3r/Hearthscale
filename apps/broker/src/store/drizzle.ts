import { randomUUID } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import { device, pairingCode, session, type Database } from '@hearthscale/db';
import type {
  AgentFolder,
  AgentSkill,
  HardwareInfo,
  InstalledModel,
  McpServerStatus,
} from '@hearthscale/protocol';
import type {
  DevicePresenceUpdate,
  DeviceRecord,
  NewDevice,
  PairingCodeRecord,
  SessionRecord,
  Store,
} from './types.js';

/**
 * Postgres implementation of {@link Store}.
 *
 * The schema is owned by `packages/db` and shared with the web app — the broker
 * reads and writes the device, pairing and presence rows, and only ever *reads*
 * Better Auth's session table.
 *
 * This is the adapter that makes the broker durable; `MemoryStore` remains for
 * tests and local development. Both are held to the same contract test, so a
 * behavioural difference between them fails the build rather than surfacing as
 * a bug in production only.
 */
export class DrizzleStore implements Store {
  readonly #db: Database;

  constructor(db: Database) {
    this.#db = db;
  }

  // --- Devices ---

  async createDevice(input: NewDevice): Promise<DeviceRecord> {
    const [row] = await this.#db
      .insert(device)
      .values({
        id: randomUUID(),
        userId: input.userId,
        name: input.name,
        tokenHash: input.tokenHash,
      })
      .returning();
    if (!row) throw new Error('failed to insert device');
    return toDeviceRecord(row);
  }

  async getDevice(deviceId: string): Promise<DeviceRecord | null> {
    const [row] = await this.#db.select().from(device).where(eq(device.id, deviceId)).limit(1);
    return row ? toDeviceRecord(row) : null;
  }

  async getDeviceByTokenHash(tokenHash: string): Promise<DeviceRecord | null> {
    const [row] = await this.#db
      .select()
      .from(device)
      .where(eq(device.tokenHash, tokenHash))
      .limit(1);
    return row ? toDeviceRecord(row) : null;
  }

  async listDevicesByUser(userId: string): Promise<DeviceRecord[]> {
    const rows = await this.#db
      .select()
      .from(device)
      .where(eq(device.userId, userId))
      .orderBy(device.createdAt);
    return rows.map(toDeviceRecord);
  }

  async updateDevicePresence(deviceId: string, presence: DevicePresenceUpdate): Promise<void> {
    await this.#db
      .update(device)
      .set({
        online: presence.online,
        lastSeenAt: presence.lastSeenAt,
        // Only `device.hello` carries these; a plain heartbeat must not blank
        // them, hence the conditional spreads rather than unconditional writes.
        ...(presence.hardware !== undefined ? { hardware: presence.hardware } : {}),
        ...(presence.models !== undefined ? { models: presence.models } : {}),
        ...(presence.agentFolders !== undefined ? { agentFolders: presence.agentFolders } : {}),
        ...(presence.mcpServers !== undefined ? { mcpServers: presence.mcpServers } : {}),
        ...(presence.agentSkills !== undefined ? { agentSkills: presence.agentSkills } : {}),
        ...(presence.agentMemoryNotes !== undefined
          ? { agentMemoryNotes: presence.agentMemoryNotes }
          : {}),
        ...(presence.name !== undefined ? { name: presence.name } : {}),
      })
      .where(eq(device.id, deviceId));
  }

  async markAllDevicesOffline(): Promise<void> {
    await this.#db.update(device).set({ online: false }).where(eq(device.online, true));
  }

  async revokeDevice(deviceId: string, revokedAt: Date): Promise<void> {
    await this.#db.update(device).set({ revokedAt, online: false }).where(eq(device.id, deviceId));
  }

  // --- Pairing ---

  async createPairingCode(record: PairingCodeRecord): Promise<void> {
    await this.#db.insert(pairingCode).values({
      code: record.code,
      status: record.status,
      userId: record.userId,
      deviceName: record.deviceName,
      expiresAt: record.expiresAt,
      createdAt: record.createdAt,
    });
  }

  async getPairingCode(code: string): Promise<PairingCodeRecord | null> {
    const [row] = await this.#db
      .select()
      .from(pairingCode)
      .where(eq(pairingCode.code, code))
      .limit(1);
    if (!row) return null;
    return {
      code: row.code,
      status: row.status,
      userId: row.userId,
      deviceName: row.deviceName,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }

  async updatePairingCode(code: string, patch: Partial<PairingCodeRecord>): Promise<void> {
    await this.#db
      .update(pairingCode)
      .set({
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.userId !== undefined ? { userId: patch.userId } : {}),
        ...(patch.deviceName !== undefined ? { deviceName: patch.deviceName } : {}),
        ...(patch.expiresAt !== undefined ? { expiresAt: patch.expiresAt } : {}),
      })
      .where(eq(pairingCode.code, code));
  }

  async deletePairingCode(code: string): Promise<void> {
    await this.#db.delete(pairingCode).where(eq(pairingCode.code, code));
  }

  // --- Auth (read-only; Better Auth owns these rows) ---

  async findSessionByToken(sessionToken: string): Promise<SessionRecord | null> {
    // Expiry is filtered in SQL as well as checked by the caller: an expired row
    // should never leave the database layer in the first place.
    const [row] = await this.#db
      .select({ userId: session.userId, expiresAt: session.expiresAt })
      .from(session)
      .where(and(eq(session.token, sessionToken), gt(session.expiresAt, new Date())))
      .limit(1);
    return row ? { userId: row.userId, expiresAt: row.expiresAt } : null;
  }
}

type DeviceRow = typeof device.$inferSelect;

function toDeviceRecord(row: DeviceRow): DeviceRecord {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    tokenHash: row.tokenHash,
    // `jsonb` is `unknown` to Drizzle. These columns are only ever written by
    // this broker from already-validated protocol payloads, so the assertion is
    // narrowing our own data rather than trusting a third party.
    hardware: (row.hardware as HardwareInfo | null) ?? null,
    models: (row.models as InstalledModel[] | null) ?? [],
    agentFolders: (row.agentFolders as AgentFolder[] | null) ?? [],
    mcpServers: (row.mcpServers as McpServerStatus[] | null) ?? [],
    agentSkills: (row.agentSkills as AgentSkill[] | null) ?? [],
    agentMemoryNotes: row.agentMemoryNotes ?? 0,
    online: row.online,
    lastSeenAt: row.lastSeenAt,
    createdAt: row.createdAt,
    revokedAt: row.revokedAt,
  };
}
