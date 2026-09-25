/**
 * Attachments and their tokens. The bootstrap token lives in the keychain
 * and is exchanged for one attachment per desktop window, tray or CLI
 * command; an attachment token lives in memory for one boot. An attachment
 * is live while its event stream is open and for a grace after the stream
 * closes, so a dropped connection reopens with the same token and keeps
 * its id; after the grace, a detach or a restart, it has ended and its
 * token answers `unauthorized`. A realm token is minted for one app's
 * guest inside one window, bound to that attachment and to the guest's
 * instance, and ends with the attachment or the app.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import type { SurfaceAttachment } from '@hearthscale/contract';

/** How long an attachment stays live after its stream closes. */
export const ATTACHMENT_GRACE_MS = 10_000;

export type DetachReason = 'closed' | 'detached' | 'restart';

/** What a realm token names. */
export interface RealmToken {
  token: string;
  app: string;
  /** The guest's `webContents` id, as the desktop's main process bound it. */
  instance: string;
  attachment: string;
}

interface Live {
  attachment: SurfaceAttachment;
  token: string;
  /** Open event streams; the grace timer runs while this is zero. */
  streams: number;
  grace: NodeJS.Timeout | null;
  realms: Set<string>;
  views: Set<string>;
}

/** One view a window hosts: the app whose view it is, the app whose
 *  session hosts it, that session, and the tool result it renders. The
 *  instance id is known to the window alone and ends with the attachment. */
export interface ViewInstance {
  instance: string;
  app: string;
  host: string;
  session: string;
  call: string;
  attachment: string;
}

/** What a token resolves to: an attachment, or a realm of one. */
export type Resolved =
  | { kind: 'surface'; attachment: SurfaceAttachment }
  | { kind: 'realm'; attachment: SurfaceAttachment; realm: RealmToken };

export class Attachments {
  private readonly byToken = new Map<string, Live>();
  private readonly byId = new Map<string, Live>();
  private readonly realms = new Map<string, RealmToken>();
  private readonly views = new Map<string, ViewInstance>();

  constructor(
    private readonly onEnded: (attachment: SurfaceAttachment, reason: DetachReason) => void,
    private readonly onRealmEnded: (realm: RealmToken) => void,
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
      realms: new Set(),
      views: new Set(),
    };
    this.byToken.set(live.token, live);
    this.byId.set(attachment.id, live);
    this.armGrace(live);
    return { surface: attachment, token: live.token };
  }

  /** The live attachment or realm a token names, or null. */
  resolve(token: string): Resolved | null {
    const live = this.byToken.get(token);
    if (live) return { kind: 'surface', attachment: live.attachment };
    const realm = this.realms.get(token);
    const holder = realm ? this.byId.get(realm.attachment) : undefined;
    if (!realm || !holder) return null;
    return { kind: 'realm', attachment: holder.attachment, realm };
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

  /** Every view instance of an app ends with its realms: the app was
   *  disabled, updated or removed. */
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

  /** Mints a realm token for an app's guest inside an attachment. */
  mintRealm(attachmentId: string, app: string, instance: string): RealmToken | null {
    const live = this.byId.get(attachmentId);
    if (!live) return null;
    const realm: RealmToken = {
      token: randomBytes(32).toString('hex'),
      app,
      instance,
      attachment: attachmentId,
    };
    this.realms.set(realm.token, realm);
    live.realms.add(realm.token);
    return realm;
  }

  /** Every realm token of an app ends: the app was disabled, updated or
   *  removed. */
  endRealmsOf(app: string): void {
    for (const realm of [...this.realms.values()]) {
      if (realm.app === app) this.endRealm(realm.token);
    }
  }

  private endRealm(token: string): void {
    const realm = this.realms.get(token);
    if (!realm) return;
    this.realms.delete(token);
    this.byId.get(realm.attachment)?.realms.delete(token);
    this.onRealmEnded(realm);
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

  /** Ends one attachment: its token and its realms' answer
   *  `unauthorized` from now. */
  end(id: string, reason: DetachReason): boolean {
    const live = this.byId.get(id);
    if (!live) return false;
    if (live.grace) clearTimeout(live.grace);
    this.byId.delete(id);
    this.byToken.delete(live.token);
    for (const token of [...live.realms]) this.endRealm(token);
    for (const instance of [...live.views]) this.endView(instance);
    this.onEnded(live.attachment, reason);
    return true;
  }

  /** Every attachment ends with the boot. */
  endAll(reason: DetachReason): void {
    for (const id of [...this.byId.keys()]) this.end(id, reason);
  }
}
