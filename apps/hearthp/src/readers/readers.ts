/**
 * Readers: the file formats an installed app's backend converts to text
 * for the read tool. A manifest claims extensions under a format id in
 * `contributes.formats`; the backend registers a live reader for the
 * format when it activates. A reading app's own claim serves it first;
 * a reader the person promoted, through a `reader` grant on the
 * extension, serves every app. `.pdf` is the core's and never an app's
 * to claim. A reader's failure is the reader's, never the calling app's.
 */
import type { CallContext, PlatformEvent, PrincipalRef, ReaderClaim } from '@hearthscale/contract';
import type { AuthorityLog } from '../authority/log.ts';
import type { GrantStore } from '../authority/grants.ts';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { HostSupervisor } from '../apps/hosts.ts';

/** The most a reader is handed, so a JSON line stays a message. */
const READER_MAX_BYTES = 16 * 1024 * 1024;

export interface ReadersOptions {
  catalogue: AppCatalogue;
  grants: GrantStore;
  hosts: HostSupervisor;
  authority: AuthorityLog;
  emit(event: PlatformEvent): void;
}

export class Readers {
  /** The formats each host instance registered; a restarted host
   *  registers again. */
  private readonly live = new Map<string, { instance: string; formats: Set<string> }>();

  constructor(private readonly options: ReadersOptions) {}

  /** Every extension an enabled app claims, with the format that serves it. */
  private declared(app: string): Map<string, string> {
    const out = new Map<string, string>();
    const manifest = this.options.catalogue.manifest(app);
    for (const format of manifest?.contributes?.formats ?? []) {
      for (const ext of format.extensions) {
        if (ext.toLowerCase() === '.pdf') continue;
        out.set(ext.toLowerCase(), format.id);
      }
    }
    return out;
  }

  private promoted(app: string, extension: string): boolean {
    return this.options.grants
      .forPrincipal({ kind: 'app', id: app })
      .some((g) => g.right === 'reader' && g.subject === extension);
  }

  private isLive(app: string, format: string): boolean {
    const held = this.live.get(app);
    const env = this.options.hosts.environment(app);
    return !!held && !!env && held.instance === env.instance && held.formats.has(format);
  }

  claims(): ReaderClaim[] {
    const out: ReaderClaim[] = [];
    for (const record of this.options.catalogue.records()) {
      if (record.state !== 'enabled') continue;
      for (const [extension, format] of this.declared(record.id)) {
        out.push({
          app: record.id,
          format,
          extension,
          promoted: this.promoted(record.id, extension),
          live: this.isLive(record.id, format),
        });
      }
    }
    return out;
  }

  /** The reader that serves an extension for one app: its own claim, else
   *  a promoted one. */
  ownerFor(readingApp: string, extension: string): { app: string; format: string } | null {
    const ext = extension.toLowerCase();
    const own = this.declared(readingApp).get(ext);
    if (own) return { app: readingApp, format: own };
    for (const record of this.options.catalogue.records()) {
      if (record.state !== 'enabled' || record.id === readingApp) continue;
      const format = this.declared(record.id).get(ext);
      if (format && this.promoted(record.id, ext)) return { app: record.id, format };
    }
    return null;
  }

  /** A backend's registration, held for the host instance that made it. */
  register(app: string, format: string): void {
    const env = this.options.hosts.environment(app);
    if (!env) return;
    const held = this.live.get(app);
    if (held && held.instance === env.instance) held.formats.add(format);
    else this.live.set(app, { instance: env.instance, formats: new Set([format]) });
    this.options.emit({ type: 'reader.changed' });
  }

  unregister(app: string, format: string): void {
    this.live.get(app)?.formats.delete(format);
    this.options.emit({ type: 'reader.changed' });
  }

  /** The text of a file through the reader `ownerFor` found, as a call
   *  with its own context. The host is started when it is not up, so its
   *  backend can register. */
  async convert(
    owner: { app: string; format: string },
    extension: string,
    name: string,
    bytes: Buffer,
    context: CallContext & { call: string },
    signal: AbortSignal,
  ): Promise<string> {
    if (bytes.byteLength > READER_MAX_BYTES) {
      throw new Error(`${name} is larger than a reader takes (16 MiB)`);
    }
    const appName = this.options.catalogue.manifest(owner.app)?.name ?? owner.app;
    await this.options.hosts.instanceOf(owner.app);
    if (!this.isLive(owner.app, owner.format)) {
      throw new Error(`the reader for ${extension} (${appName}) is not available`);
    }
    try {
      const answer = await this.options.hosts.readerInvoke(
        owner.app,
        { format: owner.format, name, bytes: bytes.toString('base64') },
        context,
        signal,
      );
      return answer.text;
    } catch (e) {
      throw new Error(
        `the reader for ${extension} (${appName}) failed: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  /** Promotion: the reader serves every app; demotion takes that back. */
  async promote(app: string, extension: string, by: PrincipalRef): Promise<void> {
    const ext = extension.toLowerCase();
    if (!this.declared(app).has(ext)) throw new Error(`${app} claims no reader for ${ext}`);
    const name = this.options.catalogue.manifest(app)?.name ?? app;
    const grant = {
      principal: { kind: 'app' as const, id: app },
      right: 'reader' as const,
      subject: ext,
      label: `${name} reads ${ext} files for every app`,
      createdAt: new Date().toISOString(),
    };
    if (await this.options.grants.add(grant)) {
      await this.options.authority.append(by, { type: 'grant.added', grant });
      this.options.emit({ type: 'grant.changed' });
    }
    this.options.emit({ type: 'reader.changed' });
  }

  async demote(app: string, extension: string, by: PrincipalRef): Promise<void> {
    const removed = await this.options.grants.revoke({
      principal: { kind: 'app', id: app },
      right: 'reader',
      subject: extension.toLowerCase(),
    });
    if (removed) {
      await this.options.authority.append(by, { type: 'grant.revoked', grant: removed });
      this.options.emit({ type: 'grant.changed' });
    }
    this.options.emit({ type: 'reader.changed' });
  }
}
