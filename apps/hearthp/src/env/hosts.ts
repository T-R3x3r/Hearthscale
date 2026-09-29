/**
 * The host rules the relay and the fence's proxy share: an allowlist
 * entry is `host[:port]`, `*.domain[:port]`, or `*` for any host, and a
 * name is dialled only at the address it resolved to when it was checked.
 * A name that resolves to a loopback, link-local or private address is
 * refused unless the allowlist names that host itself, which is its own
 * consent fact; `*` names none.
 */
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

/** The allowlist entry that covers every host. */
export const ANY_HOST = '*';

/** The refusal of a host that is, or resolves to, a private address the
 *  allowlist does not name. */
export class PrivateAddress extends Error {}

/** The unspecified, loopback, link-local, private and shared ranges. An
 *  IPv4 address written as IPv6 matches its IPv4 range. */
const PRIVATE = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
] as const) {
  PRIVATE.addSubnet(address, prefix, 'ipv4');
}
for (const [address, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
] as const) {
  PRIVATE.addSubnet(address, prefix, 'ipv6');
}

/** Whether an address is unspecified, loopback, link-local or private. */
function isPrivateAddress(address: string): boolean {
  const family = isIP(address);
  return family !== 0 && PRIVATE.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

/** An entry's host and port: an IPv6 address stands alone or in brackets
 *  before its port. */
function split(entry: string): { host: string; port: number | null } {
  if (isIP(entry) === 6) return { host: entry.toLowerCase(), port: null };
  const bracketed = /^\[([^\]]+)\](?::(\d+))?$/.exec(entry);
  if (bracketed) {
    return { host: bracketed[1]!.toLowerCase(), port: bracketed[2] ? Number(bracketed[2]) : null };
  }
  const at = entry.lastIndexOf(':');
  return at === -1
    ? { host: entry.toLowerCase(), port: null }
    : { host: entry.slice(0, at).toLowerCase(), port: Number(entry.slice(at + 1)) };
}

/** Whether one allowlist entry covers a host and port. */
function covers(entry: string, host: string, port: number): boolean {
  if (entry === ANY_HOST) return true;
  const { host: e, port: entryPort } = split(entry);
  if (entryPort !== null && entryPort !== port) return false;
  const h = host.toLowerCase();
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
  return allow.some((entry) => split(entry).host === h);
}

/** Whether a host given as an address is one the allowlist may not reach:
 *  a loopback, link-local or private address it does not name. A name is
 *  checked where it resolves. */
export function refusedAddress(host: string, allow: string[]): boolean {
  return isPrivateAddress(host) && !named(host, allow);
}

/** The address a host is dialled at, or the refusal in words: a name that
 *  does not resolve, or a `PrivateAddress` for one that lands on a
 *  private address the allowlist does not name. */
export async function resolveAllowed(
  host: string,
  allow: string[],
): Promise<{ address: string; family: 4 | 6 }> {
  const found = await lookup(host).catch((e: unknown) => {
    throw new Error(`${host} does not resolve: ${e instanceof Error ? e.message : String(e)}`);
  });
  if (isPrivateAddress(found.address) && !named(host, allow)) {
    throw new PrivateAddress(`${host} resolves to a private address, which may not be reached`);
  }
  return { address: found.address, family: found.family as 4 | 6 };
}
