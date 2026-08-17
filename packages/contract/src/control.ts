/**
 * Control: the first-party half of the contract — everything the OpenAI
 * shape cannot express. Served by the inference client beside the generation
 * routes.
 *
 * Stubs: shapes fill in as the desktop harness and inference client grow
 * their first vertical slice.
 */

/** The handshake. Version mismatch is answered, never silently dropped. */
export interface HelloRequest {
  contractVersion: string;
}

export interface HelloResponse {
  contractVersion: string;
  /** Set when the requester's major version is older than the server's:
   *  a human-readable statement that the requester must update. The
   *  requester surfaces it; it does not retry. */
  outdated?: string;
}

/** The curated model set installed on this inference host. */
export interface TierBundle {
  /** e.g. "top" | "mid" — the curated hardware tiers from the vision doc. */
  tier: string;
  /** Bundle version; requesters pin harness behaviour to this. */
  version: string;
  models: ModelInfo[];
}

export interface ModelInfo {
  id: string;
  /** Human name for surfaces; the id stays the API handle. */
  name: string;
  /** The task the router selects this model for (chat, image, voice, …). */
  role: string;
  /** Which tool-call format the model emits — a statement about output
   *  format, never about execution authority. */
  toolCallFormat: 'native' | 'generic' | 'none';
  contextLength: number;
  /** "cloud" for provider-proxied models. Absent means local — surfaces
   *  must render cloud models visibly distinct; a cloud path is never
   *  silent. */
  location?: 'cloud';
}

/** Eviction is synchronous — a killed engine process — so it is never an
 *  observable state. */
export type ModelLoadState = 'cold' | 'loading' | 'resident';

export interface ModelStatus {
  id: string;
  state: ModelLoadState;
  /** 0..1 while `loading`; the desktop UI's loading animation reads this. */
  progress?: number;
}

export interface DownloadProgress {
  modelId: string;
  receivedBytes: number;
  totalBytes: number;
}

export interface HealthStatus {
  ok: boolean;
  /** Engine and host details a requester may show in diagnostics. */
  detail?: string;
}
