/**
 * The pairing broker (`docs/PLATFORM.md` §4.2): a ticket the platform
 * shows, a dial the surface makes over the ungated pairing ALPN, and a
 * fingerprint the person at the platform machine confirms by hand. A
 * photographed QR pairs nobody; the confirm is the trust act.
 *
 * `start` opens a short-lived window and returns the ticket. The iroh
 * listener's `onPair` calls `present` when a surface dials; that records
 * the peer key and its fingerprint and parks until `confirm` (from the
 * platform machine) resolves it. On confirm the surface is written to
 * `surfaces.json` and its key becomes a principal.
 */
import { randomUUID } from 'node:crypto';
import type { PlatformEvent } from '@hearthscale/contract';
import type { AuthorityLog } from './authority.ts';
import type { IrohAddr, PairVerdict } from './iroh.ts';
import type { SurfaceStore } from './surfaces.ts';

const PAIR_TTL_MS = 5 * 60_000;

interface Pending {
  pairingId: string;
  label: string;
  createdAt: number;
  /** Set when a surface dials and presents its key. */
  peerKey?: string;
  fingerprint?: string;
  resolve?: (verdict: PairVerdict) => void;
}

/** One pairing as a surface waiting to confirm it appears in the UI. */
export interface PendingPairing {
  pairingId: string;
  label: string;
  fingerprint: string | null;
}

export interface PairingBrokerOptions {
  surfaces: SurfaceStore;
  authority: AuthorityLog;
  emit: (event: PlatformEvent) => void;
  /** The endpoint's own address, wrapped into the ticket. */
  addr: () => IrohAddr | null;
}

/** The short, human-comparable form of an endpoint key. */
export function fingerprintOf(peerKey: string): string {
  const s = peerKey.replace(/[^a-z0-9]/gi, '').toLowerCase();
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}

export class PairingBroker {
  private readonly pending = new Map<string, Pending>();

  constructor(private readonly options: PairingBrokerOptions) {}

  /** Opens a pairing window and returns the ticket the surface dials. The
   *  ticket is the endpoint address; the surface presents its own key. */
  start(label?: string): { pairingId: string; ticket: IrohAddr } | null {
    const addr = this.options.addr();
    if (!addr) return null;
    const pairingId = randomUUID();
    const entry: Pending = {
      pairingId,
      label: label ?? 'A paired device',
      createdAt: Date.now(),
    };
    this.pending.set(pairingId, entry);
    setTimeout(() => this.expire(pairingId), PAIR_TTL_MS).unref?.();
    return { pairingId, ticket: addr };
  }

  /** The listener's `onPair`: a surface dialed and presented its key.
   *  Records the fingerprint, shows it, and parks until confirmed. */
  present(req: { peerKey: string; pairingId?: string; label?: string }): Promise<PairVerdict> {
    const entry = req.pairingId ? this.pending.get(req.pairingId) : undefined;
    if (!entry) return Promise.resolve({ ok: false });
    entry.peerKey = req.peerKey;
    entry.fingerprint = fingerprintOf(req.peerKey);
    if (req.label) entry.label = req.label;
    this.options.emit({ type: 'surface/pairing' });
    return new Promise<PairVerdict>((resolve) => {
      entry.resolve = resolve;
    });
  }

  /** The platform machine's verdict on a shown fingerprint. On accept the
   *  surface's key is recorded and it becomes a principal. */
  async confirm(pairingId: string, accept: boolean): Promise<PairVerdict> {
    const entry = this.pending.get(pairingId);
    if (!entry || !entry.peerKey || !entry.resolve) return { ok: false };
    this.pending.delete(pairingId);
    if (!accept) {
      entry.resolve({ ok: false });
      return { ok: false };
    }
    const id = randomUUID();
    await this.options.surfaces.add({
      id,
      label: entry.label,
      createdAt: new Date().toISOString(),
      peerKey: entry.peerKey,
    });
    await this.options.authority.append('surface.paired', entry.label, { surface: id });
    this.options.emit({ type: 'surface/pairing' });
    const verdict: PairVerdict = { ok: true, surfaceId: id };
    entry.resolve(verdict);
    return verdict;
  }

  /** The pairings a surface has dialed and is waiting to confirm. */
  list(): PendingPairing[] {
    return [...this.pending.values()]
      .filter((p) => p.peerKey)
      .map((p) => ({ pairingId: p.pairingId, label: p.label, fingerprint: p.fingerprint ?? null }));
  }

  private expire(pairingId: string): void {
    const entry = this.pending.get(pairingId);
    if (!entry) return;
    this.pending.delete(pairingId);
    entry.resolve?.({ ok: false });
  }
}
