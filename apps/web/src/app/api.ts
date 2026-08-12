/**
 * Product API client.
 *
 * Unlike the marketing page's fail-soft `getHealth`, these calls surface
 * failures: the device dashboard showing an empty list because a request
 * quietly failed would be worse than showing an error.
 */

export interface DeviceSummary {
  id: string;
  name: string | null;
  online: boolean;
  lastSeenAt: string | null;
  hardware: { platform: string; chip: string; memoryBytes: number } | null;
  /** `toolSupport` is absent on mirrors written before the field existed;
   *  treat missing as "can't", never as "probably can". */
  models: { id: string; name: string; toolSupport?: 'native' | 'generic' | 'none' }[];
  /** Display snapshot of the device's granted folders; stale between connects. */
  agentFolders?: { path: string; write: boolean }[];
  /** Display snapshot of the device's MCP servers; same staleness. */
  mcpServers?: {
    name: string;
    status: 'disabled' | 'connecting' | 'ready' | 'failed' | 'skipped';
    toolCount: number;
    error?: string;
  }[];
  /** Display snapshot of the device's installed skills; same staleness. A
   *  skill that failed to load appears with `loaded: false` and the reason. */
  agentSkills?: { name: string; description: string; loaded: boolean; error?: string }[];
  /** How many notes the agent has recorded on the device. A count only — the
   *  notes themselves never leave the machine. */
  agentMemoryNotes?: number;
  createdAt: string;
}

export type PersistedMessageStatus = 'streaming' | 'complete' | 'cancelled' | 'error';
export type PersistedFinishReason = 'stop' | 'length' | 'cancelled';
export type PersistedErrorCode =
  'DEVICE_OFFLINE' | 'MODEL_NOT_LOADED' | 'TIMEOUT' | 'CANCELLED' | 'UNAUTHORIZED' | 'INTERNAL';

/** One stored tool part: the wire shape minus the requestId the row implies. */
export interface StoredPart {
  partId: string;
  kind: 'tool';
  status: 'pending' | 'running' | 'completed' | 'failed';
  title: string;
  detail?: string | undefined;
}

export interface PersistedMessage {
  id: string;
  deviceId: string | null;
  model: string | null;
  role: 'system' | 'user' | 'assistant';
  content: string;
  status: PersistedMessageStatus;
  requestId: string | null;
  finishReason: PersistedFinishReason | null;
  errorCode: PersistedErrorCode | null;
  errorMessage: string | null;
  sequence: number;
  revision: number;
  parts: StoredPart[];
  createdAt: string;
  updatedAt: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  model: string;
  pinned: boolean;
  /**
   * Compaction watermark (§7.6): messages at or below this sequence are
   * covered by `compactionSummary` and are no longer sent to the model. They
   * are still rendered — compaction changes what the model reads, not what
   * the user can read back.
   */
  compactedThroughSequence?: number | null;
  compactionSummary?: string | null;
  createdAt: string;
  updatedAt: string;
  device: {
    id: string;
    name: string | null;
    online: boolean;
    available: boolean;
  } | null;
}

export interface ConversationDetail extends ConversationSummary {
  messages: PersistedMessage[];
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

/** Same-origin so the browser sends its HttpOnly Better Auth cookie. */
export const MACOS_CLIENT_DOWNLOAD_URL = '/api/downloads/macos';
export const WINDOWS_CLIENT_DOWNLOAD_URL = '/api/downloads/windows';

export type ClientPlatform = 'mac' | 'windows' | 'other';

/**
 * Which installer this visitor most likely wants. UA sniffing is fine here:
 * a wrong answer swaps which of two working links is primary, nothing more.
 * `other` (Linux, phones) defaults to Mac — the original ship target — until
 * there is something better to offer.
 */
export function detectPlatform(): ClientPlatform {
  const platform = (
    (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform ??
    ''
  ).toLowerCase();
  if (platform.startsWith('win')) return 'windows';
  if (platform.startsWith('mac')) return 'mac';
  return 'other';
}

/** The primary/secondary installer links for this visitor's platform. */
export function clientDownloads(): { primary: { href: string }; secondary: { href: string } } {
  const mac = { href: MACOS_CLIENT_DOWNLOAD_URL };
  const windows = { href: WINDOWS_CLIENT_DOWNLOAD_URL };
  return detectPlatform() === 'windows'
    ? { primary: windows, secondary: mac }
    : { primary: mac, secondary: windows };
}

export async function request<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: { accept: 'application/json', ...(init?.headers ?? {}) },
    });
  } catch {
    return { ok: false, status: 0, error: 'Could not reach the server' };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON response — fall through to the status-based message.
  }

  if (!response.ok) {
    const error =
      typeof (body as { error?: unknown } | null)?.error === 'string'
        ? (body as { error: string }).error
        : `Request failed (${response.status})`;
    return { ok: false, status: response.status, error };
  }
  return { ok: true, data: body as T };
}

export const listDevices = () => request<{ ok: true; devices: DeviceSummary[] }>('/api/devices');

export const getRuntimeConfig = () =>
  request<{ ok: true; brokerWebSocketUrl: string | null }>('/api/config');

export const renameDevice = (id: string, name: string) =>
  request<{ ok: true }>(`/api/devices/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });

export const unpairDevice = (id: string) =>
  request<{ ok: true; disconnected: boolean }>(`/api/devices/${id}`, { method: 'DELETE' });

export const confirmPairingCode = (code: string, deviceName?: string) =>
  request<{ ok: true }>('/api/pair', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, ...(deviceName ? { deviceName } : {}) }),
  });

export const listConversations = (options: { limit?: number; cursor?: string } = {}) => {
  const query = new URLSearchParams();
  if (options.limit !== undefined) query.set('limit', String(options.limit));
  if (options.cursor !== undefined) query.set('cursor', options.cursor);
  const suffix = query.size > 0 ? `?${query.toString()}` : '';
  return request<{
    ok: true;
    conversations: ConversationSummary[];
    nextCursor: string | null;
  }>(`/api/conversations${suffix}`);
};

export const getConversation = (id: string) =>
  request<{ ok: true; conversation: ConversationDetail }>(
    `/api/conversations/${encodeURIComponent(id)}`,
  );

export const createConversation = (input: {
  deviceId: string;
  model: string;
  content: string;
  requestId: string;
}) =>
  request<{ ok: true; created: boolean; conversation: ConversationDetail }>('/api/conversations', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });

export const appendConversationTurn = (
  id: string,
  input: {
    content: string;
    requestId: string;
    deviceId?: string;
    model?: string;
  },
) =>
  request<{ ok: true; created: boolean; conversation: ConversationDetail }>(
    `/api/conversations/${encodeURIComponent(id)}/turns`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    },
  );

export type AssistantMessageUpdate = { parts?: StoredPart[] } & (
  | { content: string; revision: number; status: 'streaming' }
  | {
      content: string;
      revision: number;
      status: 'complete';
      finishReason: 'stop' | 'length';
    }
  | { content: string; revision: number; status: 'cancelled' }
  | {
      content: string;
      revision: number;
      status: 'error';
      errorCode: PersistedErrorCode;
      errorMessage: string;
    }
);

export const updateAssistantMessage = (
  conversationId: string,
  messageId: string,
  update: AssistantMessageUpdate,
) => {
  const body = JSON.stringify(update);
  // A terminal status records an outcome the user already watched happen —
  // their Stop click, a completion, an error. The page shows it immediately
  // from local state, so a reload or tab close in that same instant would
  // silently abort this write and leave the row "streaming" forever.
  // `keepalive` lets the browser finish the request after the document is
  // gone. Browsers cap in-flight keepalive bodies at 64 KiB; a longer
  // transcript falls back to a plain fetch (its content is already saved by
  // the streaming checkpoints — only the final status would be at risk).
  const keepalive = update.status !== 'streaming' && new Blob([body]).size < 60_000;
  return request<{ ok: true; applied: boolean; message: PersistedMessage }>(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body,
      keepalive,
    },
  );
};

/** Sidebar metadata verbs — rename, pin, archive — share one PATCH. */
export const updateConversation = (
  id: string,
  patch: {
    title?: string;
    pinned?: boolean;
    archived?: boolean;
    compactedThroughSequence?: number;
    compactionSummary?: string;
  },
) =>
  request<{ ok: true }>(`/api/conversations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  });

export const deleteConversation = (id: string) =>
  request<{ ok: true }>(`/api/conversations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

// ---------- Admin ----------
// Mirrors `apps/api/src/routes/admin.ts`. Every shape here is activity, never
// content: no message bodies and no conversation titles cross this boundary.

export type UserRole = 'user' | 'admin';

export interface AdminOverview {
  totals: {
    users: number;
    admins: number;
    devices: number;
    devicesOnline: number;
    devicesRevoked: number;
    conversations: number;
    messages: number;
    activeSessions: number;
  };
  lastSevenDays: { users: number; conversations: number; messages: number };
  daily: { day: string; users: number; conversations: number; messages: number }[];
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
  devices: number;
  devicesOnline: number;
  conversations: number;
  messages: number;
  lastActiveAt: string | null;
}

export interface AdminDevice {
  id: string;
  name: string | null;
  online: boolean;
  lastSeenAt: string | null;
  hardware: { platform: string; chip: string; memoryBytes: number } | null;
  models: { id: string; name: string }[];
  revokedAt: string | null;
  createdAt: string;
  userId: string;
  userEmail: string;
}

export interface AdminActivityRow {
  id: string;
  model: string;
  createdAt: string;
  updatedAt: string;
  archived: boolean;
  userEmail: string;
  deviceName: string | null;
  messages: number;
  errors: number;
}

/**
 * Session-gated, not admin-gated: the shell asks this on every load to decide
 * whether the account sees an Admin entry at all, so a plain user must get a
 * clean `admin: false` rather than a 403.
 */
export const getAdminAccess = () =>
  request<{ ok: true; admin: boolean; email: string; name: string }>('/api/admin/access');

export const getAdminOverview = () => request<{ ok: true } & AdminOverview>('/api/admin/overview');

export const listAdminUsers = (query = '') =>
  request<{ ok: true; users: AdminUser[] }>(
    `/api/admin/users${query.trim() === '' ? '' : `?q=${encodeURIComponent(query.trim())}`}`,
  );

export const listAdminDevices = () =>
  request<{ ok: true; devices: AdminDevice[] }>('/api/admin/devices');

export const listAdminActivity = () =>
  request<{ ok: true; conversations: AdminActivityRow[] }>('/api/admin/activity');

export const setUserRole = (id: string, role: UserRole) =>
  request<{ ok: true; user: { id: string; email: string; role: UserRole } }>(
    `/api/admin/users/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ role }),
    },
  );
