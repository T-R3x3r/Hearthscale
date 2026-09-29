/**
 * The host rules the relay and the fence's proxy share: an allowlist
 * entry is `host[:port]` or `*.domain[:port]`, and a name is dialled only
 * at an address it resolved to when it was checked. A name that resolves
 * to a loopback, link-local or private address is refused unless the
 * allowlist names that host itself, which is its own consent fact. The
 * connector sign-in reads the same private ranges.
 */
import { lookup } from 'node:dns/promises';
import { BlockList, SocketAddress, isIP } from 'node:net';

/** The loopback and unspecified ranges: an address in them reaches this
 *  computer itself. */
const THIS_COMPUTER = new BlockList();
THIS_COMPUTER.addSubnet('0.0.0.0', 8, 'ipv4');
THIS_COMPUTER.addSubnet('127.0.0.0', 8, 'ipv4');
THIS_COMPUTER.addAddress('::', 'ipv6');
THIS_COMPUTER.addAddress('::1', 'ipv6');

/** A URL's host without the brackets of an IPv6 address. */
export function bare(hostname: string): string {
  return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
}

/** Whether an address reaches this computer itself. An IPv4 address
 *  written as IPv6 counts as its IPv4 form. */
export function onThisComputer(address: string): boolean {
  const family = isIP(address);
  return family !== 0 && THIS_COMPUTER.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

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
export function isPrivateAddress(address: string): boolean {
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

/** One address a host resolved to. */
export interface Resolved {
  address: string;
  family: 4 | 6;
}

/** Every address a host resolves to, in the order the system gives them,
 *  or the refusal of a name that does not resolve, in words. An address
 *  resolves to itself. */
export async function lookupHost(host: string): Promise<Resolved[]> {
  const found = await lookup(host, { all: true }).catch((e: unknown) => {
    throw new Error(`${host} does not resolve: ${e instanceof Error ? e.message : String(e)}`);
  });
  return found.map(({ address, family }) => ({ address, family: family as 4 | 6 }));
}

/** A host as the words name it: an IPv6 address in its short form, and
 *  an IPv4 address written as IPv6 in its IPv4 form. */
export function addressWords(host: string): string {
  if (isIP(host) !== 6) return host;
  const short = new SocketAddress({ address: host, family: 'ipv6' }).address;
  const mapped = short.startsWith('::ffff:') ? short.slice('::ffff:'.length) : '';
  return isIP(mapped) === 4 ? mapped : short;
}

/** A host and a port as the words name them, an IPv6 address in
 *  brackets. */
export function hostPort(host: string, port: number): string {
  const name = addressWords(host);
  return isIP(name) === 6 ? `[${name}]:${port}` : `${name}:${port}`;
}

/** Where a host lands, in words: the host, and each address of it on this
 *  computer or the local network with where that is, or that it does not
 *  resolve. */
export async function landing(host: string): Promise<string> {
  const name = addressWords(host);
  const place = (address: string): string | null =>
    onThisComputer(address)
      ? 'on this computer'
      : isPrivateAddress(address)
        ? 'on the local network'
        : null;
  if (isIP(host) !== 0) {
    const where = place(host);
    return where ? `${name} (${where})` : name;
  }
  const found = await lookupHost(host).catch(() => null);
  if (!found) return `${name} (does not resolve)`;
  const near = new Map<string, Set<string>>();
  for (const { address } of found) {
    const where = place(address);
    if (where) near.set(where, (near.get(where) ?? new Set()).add(addressWords(address)));
  }
  const said = [...near].map(([where, list]) => `${[...list].join(' and ')} ${where}`);
  return said.length > 0 ? `${name} (resolves to ${said.join(', and ')})` : name;
}

/** The refusal of a host that resolves to a loopback, link-local or
 *  private address the allowlist does not name, in words; null when it
 *  may be reached. */
export function privateRefusal(host: string, found: Resolved[], allow: string[]): string | null {
  return found.some((f) => isPrivateAddress(f.address)) && !named(host, allow)
    ? `${host} resolves to a private address, which may not be reached`
    : null;
}

/** The address a host is dialled at, or the refusal in words: a name that
 *  does not resolve, or one that lands on a private address the allowlist
 *  does not name. */
export async function resolveAllowed(host: string, allow: string[]): Promise<Resolved> {
  const found = await lookupHost(host);
  const refusal = privateRefusal(host, found, allow);
  if (refusal) throw new Error(refusal);
  return found[0]!;
}
