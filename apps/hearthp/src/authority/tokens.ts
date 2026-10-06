/**
 * Attachments and their tokens. The bootstrap token lives in the keychain
 * and is exchanged for one attachment per desktop window, tray or CLI
 * command; an attachment token lives in memory for one boot. An attachment
 * is live while its event stream is open and for a grace after the stream
 * closes, so a dropped connection reopens with the same token and keeps
 * its id; after the grace, a detach or a restart, it has ended and its
 * token answers `unauthorized`, and the views it hosts end with it.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import type { SurfaceAttachment } from '@hearthscale/contract';

/** How long an attachment stays live after its stream closes. */
const ATTACHMENT_GRACE_MS = 10_000;

export type DetachReason = 'closed' | 'detached' | 'restart';

interface Live {
  attachment: SurfaceAttachment;
  token: string;
  /** Open event streams; the grace timer runs while this is zero. */
  streams: number;
  grace: NodeJS.Timeout | null;
  views: Set<string>;
}

/** One view a window hosts: the app whose view it is, the app whose
 *  session hosts it, that session, and the tool result it renders; a view
 *  outside any conversation is its own app's, renders no result, and keeps
 *  the tool input it opened with as JSON. The instance id is known to the
 *  window alone and ends with the attachment. */
export interface ViewInstance {
  instance: string;
  app: string;
  host: string;
  session?: string;
  call?: string;
  input?: string;
  attachment: string;
}

export class Attachments {
  private readonly byToken = new Map<string, Live>();
  private readonly byId = new Map<string, Live>();
  private readonly views = new Map<string, ViewInstance>();

  constructor(
    private readonly onEnded: (attachment: SurfaceAttachment, reason: DetachReason) => void,
  ) {}

  /** Registers one attachment; the grace runs from now, because a client
   *  that never opens its stream is one that left. */
  register(commands: boolean): { surface: SurfaceAttachment; token: string } {
    const attachment: SurfaceAttachment = { id: randomUUID(), commands };
    const live: Live = {
      attachment,
      token: randomBytes(32).toString('hex'),
      streams: 0,
      grace: null,
      views: new Set(),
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

  /** Registers one view a window hosts; the instance id answers only to
   *  that attachment. */
  mintView(
    attachmentId: string,
    view: Omit<ViewInstance, 'instance' | 'attachment'>,
  ): ViewInstance | null {
    const live = this.byId.get(attachmentId);
    if (!live) return null;
    const minted: ViewInstance = {
      ...view,
      instance: randomBytes(16).toString('hex'),
      attachment: attachmentId,
    };
    this.views.set(minted.instance, minted);
    live.views.add(minted.instance);
    return minted;
  }

  /** The view instance an attachment hosts under an id, or null. */
  viewOf(attachmentId: string, instance: string): ViewInstance | null {
    const view = this.views.get(instance);
    return view && view.attachment === attachmentId ? view : null;
  }

  /** Every view instance of an app ends: the app was disabled, updated or
   *  removed. */
  endViewsOf(app: string): void {
    for (const view of [...this.views.values()]) {
      if (view.app === app || view.host === app) this.endView(view.instance);
    }
  }

  private endView(instance: string): void {
    const view = this.views.get(instance);
    if (!view) return;
    this.views.delete(instance);
    this.byId.get(view.attachment)?.views.delete(instance);
  }

  list(): SurfaceAttachment[] {
    return [...this.byId.values()].map((live) => live.attachment);
  }

  /** Whether the attachment holds an open event stream: what a frame
   *  sent to it alone needs. */
  hasStream(id: string): boolean {
    return (this.byId.get(id)?.streams ?? 0) > 0;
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
  end(id: string, reason: DetachReason): void {
    const live = this.byId.get(id);
    if (!live) return;
    if (live.grace) clearTimeout(live.grace);
    this.byId.delete(id);
    this.byToken.delete(live.token);
    for (const instance of [...live.views]) this.endView(instance);
    this.onEnded(live.attachment, reason);
  }

  /** Every attachment ends with the boot. */
  endAll(reason: DetachReason): void {
    for (const id of [...this.byId.keys()]) this.end(id, reason);
  }
}
