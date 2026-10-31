import type { RequestHandler } from 'express';

/**
 * A per-address count of calls in windows of a minute. Each caller keeps
 * its own counts, and drops the counts of past minutes once a minute, so
 * it holds only the addresses of the last two minutes.
 */
function minuteCounts(): (ip: string) => { count: number; windowStart: number } {
  const seen = new Map<string, { count: number; windowStart: number }>();
  let swept = Date.now();
  return (ip) => {
    const now = Date.now();
    if (now - swept > 60_000) {
      for (const [address, entry] of seen) {
        if (now - entry.windowStart > 60_000) seen.delete(address);
      }
      swept = now;
    }
    const entry = seen.get(ip);
    if (!entry || now - entry.windowStart > 60_000) {
      const fresh = { count: 1, windowStart: now };
      seen.set(ip, fresh);
      return fresh;
    }
    entry.count += 1;
    return entry;
  };
}

/** A throttle for an unauthenticated write: true once one IP address has
 *  made more than `limit` calls in its minute, ten unless a caller names
 *  another. */
export function perMinute(limit = 10): (ip: string) => boolean {
  const counts = minuteCounts();
  return (ip) => counts(ip).count > limit;
}

/**
 * The limit of a public read: at most `limit` calls a minute from one IP
 * address. Every answer names the policy and what is left of it in the
 * IETF `RateLimit-Policy` and `RateLimit` fields; a call over the limit is
 * answered 429 with `Retry-After`.
 */
export function readLimit(limit: number): RequestHandler {
  const counts = minuteCounts();
  return (req, res, next) => {
    const { count, windowStart } = counts(req.ip ?? 'unknown');
    const reset = Math.max(0, Math.ceil((windowStart + 60_000 - Date.now()) / 1000));
    res.setHeader('RateLimit-Policy', `"minute";q=${limit};w=60`);
    res.setHeader('RateLimit', `"minute";r=${Math.max(0, limit - count)};t=${reset}`);
    if (count > limit) {
      res.setHeader('Retry-After', String(reset));
      res.status(429).json({ ok: false, error: 'Too many requests' });
      return;
    }
    next();
  };
}
