/**
 * A per-address throttle for an unauthenticated write: at most ten calls a
 * minute from one IP address. Each caller keeps its own count.
 */
export function perMinute(): (ip: string) => boolean {
  const seen = new Map<string, { count: number; windowStart: number }>();
  return (ip) => {
    const now = Date.now();
    const entry = seen.get(ip);
    if (!entry || now - entry.windowStart > 60_000) {
      seen.set(ip, { count: 1, windowStart: now });
      return false;
    }
    entry.count += 1;
    return entry.count > 10;
  };
}
