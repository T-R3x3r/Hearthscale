/**
 * A per-address throttle for an unauthenticated write: at most `limit`
 * calls a minute from one IP address, ten unless a caller names another.
 * Each caller keeps its own count, and drops the counts of past minutes
 * once a minute, so it holds only the addresses of the last two minutes.
 */
export function perMinute(limit = 10): (ip: string) => boolean {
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
      seen.set(ip, { count: 1, windowStart: now });
      return false;
    }
    entry.count += 1;
    return entry.count > limit;
  };
}
