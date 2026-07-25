/**
 * Fixed-window rate limiter, in-process and dependency-free.
 *
 * It guards the pairing endpoints specifically: a pairing code is a short
 * secret that mints a device token, so unlimited polling is an offline-grade
 * guessing attack against a 6-character code. Consistent with the broker's
 * single-instance MVP constraint — per-process counters are enough until
 * there is more than one process.
 */
export class RateLimiter {
  readonly #limit: number;
  readonly #windowMs: number;
  readonly #hits = new Map<string, { count: number; resetAt: number }>();

  constructor(options: { limit: number; windowMs: number }) {
    this.#limit = options.limit;
    this.#windowMs = options.windowMs;
  }

  /** Returns false when the caller has exhausted its window. */
  tryConsume(key: string, now: number = Date.now()): boolean {
    const existing = this.#hits.get(key);
    if (!existing || existing.resetAt <= now) {
      this.#hits.set(key, { count: 1, resetAt: now + this.#windowMs });
      this.#sweep(now);
      return true;
    }
    if (existing.count >= this.#limit) return false;
    existing.count += 1;
    return true;
  }

  retryAfterSeconds(key: string, now: number = Date.now()): number {
    const existing = this.#hits.get(key);
    if (!existing || existing.resetAt <= now) return 0;
    return Math.ceil((existing.resetAt - now) / 1000);
  }

  /** Opportunistic cleanup — keeps the map from growing without bound. */
  #sweep(now: number): void {
    if (this.#hits.size < 1_000) return;
    for (const [key, entry] of this.#hits) {
      if (entry.resetAt <= now) this.#hits.delete(key);
    }
  }
}
