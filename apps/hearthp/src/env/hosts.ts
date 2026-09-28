/**
 * The host rules the relay and the fence's proxy share: an allowlist
 * entry is `host[:port]`, `*.domain[:port]`, or `*` for any host, and a
 * name is dialled only at the address it resolved to when it was checked.
 * A name that resolves to a loopback, link-local or private address is
 * refused unless the allowlist names that host itself, which is its own
 * consent fact; `*` names none.
 */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/** The allowlist entry that covers every host. */
export const ANY_HOST = '*';

/** Whether an address is loopback, link-local or private. */
function isPrivateAddress(address: string): boolean {
  if (address.includes(':')) {
    const lower = address.toLowerCase();
    return (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.') ||
      lower.startsWith('::ffff:169.254.')
    );
  }
  const [a, b] = address.split('.').map(Number);
  return (
    a === 127 ||
    a === 10 ||
    a === 0 ||
    (a === 172 && b! >= 16 && b! <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b! >= 64 && b! <= 127)
  );
}

/** Whether one allowlist entry covers a host and port. */
function covers(entry: string, host: string, port: number): boolean {
  if (entry === ANY_HOST) return true;
  const at = entry.lastIndexOf(':');
  const entryHost = at === -1 ? entry : entry.slice(0, at);
  const entryPort = at === -1 ? null : Number(entry.slice(at + 1));
  if (entryPort !== null && entryPort !== port) return false;
  const h = host.toLowerCase();
  const e = entryHost.toLowerCase();
  if (e.startsWith('*.')) return h.endsWith(e.slice(1)) && h.length > e.length - 1;
  return h === e;
}

/** Whether an allowlist lets a host and port through. */
export function allows(allow: string[], host: string, port: number): boolean {
  return allow.some((entry) => covers(entry, host, port));
}

/** Whether the allowlist names the host literally, port aside. */
function named(host: string, allow: string[]): boolean {
  const h = host.toLowerCase();
  return allow.some((entry) => entry.replace(/:\d+$/, '').toLowerCase() === h);
}

/** Whether a host given as an address is one the allowlist may not reach:
 *  a loopback, link-local or private address it does not name. A name is
 *  checked where it resolves. */
export function refusedAddress(host: string, allow: string[]): boolean {
  return isIP(host) !== 0 && isPrivateAddress(host) && !named(host, allow);
}

/** The address a host is dialled at, or the refusal in words: a name that
 *  does not resolve, or one that lands on a private address the
 *  allowlist does not name. */
export async function resolveAllowed(
  host: string,
  allow: string[],
): Promise<{ address: string; family: 4 | 6 }> {
  const found = await lookup(host).catch((e: unknown) => {
    throw new Error(`${host} does not resolve: ${e instanceof Error ? e.message : String(e)}`);
  });
  if (isPrivateAddress(found.address) && !named(host, allow)) {
    throw new Error(`${host} resolves to a private address, which may not be reached`);
  }
  return { address: found.address, family: found.family as 4 | 6 };
}
