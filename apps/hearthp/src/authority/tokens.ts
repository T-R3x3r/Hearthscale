/**
 * Attachments and their tokens. The bootstrap token lives in the keychain
 * and is exchanged for one attachment per desktop window, tray or CLI
 * command; an attachment token lives in memory for one boot. An attachment
 * is live while its event stream is open and for a grace after the stream
 * closes, so a dropped connection reopens with the same token and keeps
 * its id; after the grace, a detach or a restart, it has ended and its
 * token answers `unauthorized`.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import type { SurfaceAttachment } from '@hearthscale/contract';

/** How long an attachment stays live after its stream closes. */
export const ATTACHMENT_GRACE_MS = 10_000;

export type DetachReason = 'closed' | 'detached' | 'restart';

interface Live {
  attachment: SurfaceAttachment;
  token: string;
  /** Open event streams; the grace timer runs while this is zero. */
  streams: number;
  grace: NodeJS.Timeout | null;
}

export class Attachments {
  private readonly byToken = new Map<string, Live>();
  private readonly byId = new Map<string, Live>();

  constructor(
    private readonly onEnded: (attachment: SurfaceAttachment, reason: DetachReason) => void,
  ) {}

  /** Registers one attachment; the grace runs from now, because a client
   *  that never opens its stream is one that left. */
  register(commands: boolean, peer?: string): { surface: SurfaceAttachment; token: string } {
    const attachment: SurfaceAttachment = { id: randomUUID(), commands, ...(peer && { peer }) };
    const live: Live = {
      attachment,
      token: randomBytes(32).toString('hex'),
      streams: 0,
      grace: null,
    };
    this.byToken.set(live.token, live);
    this.byId.set(attachment.id, live);
    this.armGrace(live);
    return { surface: attachment, token: live.token };
  }

  /** The live attachment a token names, or null. */
  resolve(token: string): SurfaceAttachment | null {
    return this.byToken.get(token)?.attachment ?? null;
  }

  get(id: string): SurfaceAttachment | null {
    return this.byId.get(id)?.attachment ?? null;
  }

  list(): SurfaceAttachment[] {
    return [...this.byId.values()].map((live) => live.attachment);
  }

  /** One event stream opened; the attachment is live while any is. */
  streamOpened(id: string): () => void {
    const live = this.byId.get(id);
    if (!live) return () => {};
    live.streams += 1;
    if (live.grace) {
      clearTimeout(live.grace);
      live.grace = null;
    }
    let closed = false;
    return () => {
      if (closed) return;
      closed = true;
      live.streams -= 1;
      if (live.streams === 0 && this.byId.has(id)) this.armGrace(live);
    };
  }

  private armGrace(live: Live): void {
    if (live.grace) clearTimeout(live.grace);
    live.grace = setTimeout(() => this.end(live.attachment.id, 'closed'), ATTACHMENT_GRACE_MS);
    live.grace.unref();
  }

  /** Ends one attachment: its token answers `unauthorized` from now. */
  end(id: string, reason: DetachReason): boolean {
    const live = this.byId.get(id);
    if (!live) return false;
    if (live.grace) clearTimeout(live.grace);
    this.byId.delete(id);
    this.byToken.delete(live.token);
    this.onEnded(live.attachment, reason);
    return true;
  }

  /** Every attachment ends with the boot. */
  endAll(reason: DetachReason): void {
    for (const id of [...this.byId.keys()]) this.end(id, reason);
  }
}
