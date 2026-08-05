import type {
  AgentFolder,
  AgentSkill,
  HardwareInfo,
  InstalledModel,
  McpServerStatus,
} from '@hearthscale/protocol';

/**
 * The broker's persistence port.
 *
 * Per the MVP plan the Postgres schema and its migrations are owned by
 * `apps/web` (Drizzle); the broker only reads and writes the device, pairing
 * and session tables. That app does not exist yet, so the broker talks to this
 * interface instead of inventing a schema it does not own. `MemoryStore` backs
 * it today and stays the integration-test fixture; a Drizzle adapter
 * implements the same methods once `apps/web` lands the schema.
 *
 * Every method is async so the Postgres adapter is a drop-in.
 */
export interface Store {
  // --- Devices ---
  createDevice(device: NewDevice): Promise<DeviceRecord>;
  getDevice(deviceId: string): Promise<DeviceRecord | null>;
  getDeviceByTokenHash(tokenHash: string): Promise<DeviceRecord | null>;
  listDevicesByUser(userId: string): Promise<DeviceRecord[]>;
  /**
   * Mirror of live presence, so the web app can render the device dashboard
   * from Postgres without reaching into broker memory.
   */
  updateDevicePresence(deviceId: string, presence: DevicePresenceUpdate): Promise<void>;
  /** Used on startup/shutdown to reconcile the mirror with reality. */
  markAllDevicesOffline(): Promise<void>;
  /**
   * Revoke a device. The web app sets this *before* asking the broker to close
   * the socket, so a failed or lost disconnect call degrades to "revoked the
   * next time it connects" rather than "not revoked at all".
   */
  revokeDevice(deviceId: string, revokedAt: Date): Promise<void>;

  // --- Pairing ---
  createPairingCode(record: PairingCodeRecord): Promise<void>;
  getPairingCode(code: string): Promise<PairingCodeRecord | null>;
  updatePairingCode(code: string, patch: Partial<PairingCodeRecord>): Promise<void>;
  deletePairingCode(code: string): Promise<void>;

  // --- Auth (read-only; Better Auth owns these rows) ---
  /**
   * Look up a live session. Implementations MUST NOT return an expired one —
   * an expired session should never leave the data layer, so no caller can
   * forget to check. Callers may still re-check; that is belt and braces.
   */
  findSessionByToken(sessionToken: string): Promise<SessionRecord | null>;
}

export interface NewDevice {
  userId: string;
  name: string | null;
  tokenHash: string;
}

export interface DeviceRecord {
  id: string;
  userId: string;
  name: string | null;
  tokenHash: string;
  hardware: HardwareInfo | null;
  models: InstalledModel[];
  agentFolders: AgentFolder[];
  mcpServers: McpServerStatus[];
  agentSkills: AgentSkill[];
  agentMemoryNotes: number;
  online: boolean;
  lastSeenAt: Date | null;
  createdAt: Date;
  /** Set when the device is unpaired; a revoked token is refused at hello. */
  revokedAt: Date | null;
}

export interface DevicePresenceUpdate {
  online: boolean;
  lastSeenAt: Date;
  /** Omitted on a plain heartbeat; present on `device.hello`. */
  hardware?: HardwareInfo;
  models?: InstalledModel[];
  agentFolders?: AgentFolder[];
  mcpServers?: McpServerStatus[];
  agentSkills?: AgentSkill[];
  agentMemoryNotes?: number;
  name?: string | null;
}

/**
 * A pairing code's whole life: `pending` after `/pair/init`, `confirmed` once
 * the user enters it while signed in, then deleted when the client polls and
 * collects its token. The token itself is never stored — it is minted at poll
 * time and only its hash is persisted, on the device row.
 */
export interface PairingCodeRecord {
  code: string;
  status: 'pending' | 'confirmed';
  /** Set by `/pair/confirm` — the account the device will belong to. */
  userId: string | null;
  /** Optional name the user typed while confirming. */
  deviceName: string | null;
  createdAt: Date;
  expiresAt: Date;
}

export interface SessionRecord {
  userId: string;
  expiresAt: Date;
}
