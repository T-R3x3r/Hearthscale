/**
 * Per-account ceilings on broker resources.
 *
 * Without these one account can open unlimited relay sockets and unlimited
 * concurrent generations, which on a single-instance broker means one user can
 * exhaust it for everyone. The limits are deliberately generous — several
 * devices, several browser tabs — because they exist to stop runaway or
 * malicious use, not to shape normal behaviour.
 */
export class UserQuota {
  readonly #maxConcurrentRequests: number;
  readonly #maxConnections: number;
  readonly #requests = new Map<string, number>();
  readonly #connections = new Map<string, number>();

  constructor(options: { maxConcurrentRequests: number; maxConnections: number }) {
    this.#maxConcurrentRequests = options.maxConcurrentRequests;
    this.#maxConnections = options.maxConnections;
  }

  get maxConcurrentRequests(): number {
    return this.#maxConcurrentRequests;
  }

  get maxConnections(): number {
    return this.#maxConnections;
  }

  /** Returns false when the account is already at its request ceiling. */
  tryAcquireRequest(userId: string): boolean {
    const current = this.#requests.get(userId) ?? 0;
    if (current >= this.#maxConcurrentRequests) return false;
    this.#requests.set(userId, current + 1);
    return true;
  }

  releaseRequest(userId: string): void {
    release(this.#requests, userId);
  }

  /** Returns false when the account is already at its connection ceiling. */
  tryAcquireConnection(userId: string): boolean {
    const current = this.#connections.get(userId) ?? 0;
    if (current >= this.#maxConnections) return false;
    this.#connections.set(userId, current + 1);
    return true;
  }

  releaseConnection(userId: string): void {
    release(this.#connections, userId);
  }

  requestsInFlight(userId: string): number {
    return this.#requests.get(userId) ?? 0;
  }

  connections(userId: string): number {
    return this.#connections.get(userId) ?? 0;
  }
}

/** Decrement, and drop the key at zero so the maps track live users only. */
function release(counts: Map<string, number>, userId: string): void {
  const current = counts.get(userId);
  if (current === undefined) return;
  if (current <= 1) counts.delete(userId);
  else counts.set(userId, current - 1);
}
