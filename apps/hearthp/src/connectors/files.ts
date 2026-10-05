/**
 * The files a person opened in an app, as the app's views reach them:
 * resources the host owns, at the `hearthscale-file://` address `Opens`
 * gave. Only a view of the app the file was opened in reaches it. A read
 * answers the bytes as text, or as a base64 blob for a file with a NUL
 * byte or when the view asks for one, with an ETag of the bytes. A write
 * replaces the bytes while the file on disk still has the ETag the view
 * names. A view that subscribes hears of every other change of the bytes
 * as `view.resource.updated`, until it unsubscribes or its window lets it
 * go. A call the view makes to its app's MCP server carries the file's
 * path, which the view itself never sees.
 */
import { createHash } from 'node:crypto';
import { watch, type FSWatcher } from 'node:fs';
import { access, constants, readFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import type { ReadResourceResult } from '@modelcontextprotocol/sdk/types.js';
import {
  mediaTypeOf,
  type PlatformEvent,
  type ResourceWrite,
  type ResourceWriteResult,
} from '@hearthscale/contract';
import type { Attachments, ViewInstance } from '../authority/tokens.ts';
import { Refusal, refusing } from '../authority/principals.ts';
import { reading } from '../surfaces/panel-path.ts';
import { atomicWrite } from '../tools/write.ts';

/** The most bytes one write may carry. */
const WRITE_MAX_BYTES = 64 * 1024 * 1024;

/** How long the bytes on disk must stay still before a change is told. */
const SETTLE_MS = 150;

interface OpenedFilesOptions {
  /** The file an opened file's address names, and the app it was opened
   *  in. */
  fileOf(resourceUri: string): { path: string; app: string } | null;
  attachments: Attachments;
  emit(event: PlatformEvent): void;
}

/** One opened file the views of its app subscribed to. */
interface Watched {
  watcher: FSWatcher;
  /** The ETag of the bytes last written or told. */
  known: string | null;
  views: Map<string, ViewInstance>;
  timer: NodeJS.Timeout | null;
}

const etagOf = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('base64url').slice(0, 22);

export class OpenedFiles {
  private readonly watched = new Map<string, Watched>();

  constructor(private readonly options: OpenedFilesOptions) {}

  /** The path behind an opened file's address, for a view of `app`. */
  private pathOf(app: string, uri: string): string {
    const file = this.options.fileOf(uri);
    if (!file || file.app !== app)
      throw new Refusal('not-found', `${app} has no opened file ${uri}`);
    return file.path;
  }

  /** The path of the opened file a view's tool input names in
   *  `file.resourceUri`, when it was opened in `app`. */
  pathIn(app: string, argumentsText: string): string | null {
    let input: unknown;
    try {
      input = JSON.parse(argumentsText);
    } catch {
      return null;
    }
    const uri = (input as { file?: { resourceUri?: unknown } } | null)?.file?.resourceUri;
    if (typeof uri !== 'string') return null;
    const opened = this.options.fileOf(uri);
    return opened?.app === app ? opened.path : null;
  }

  async read(
    app: string,
    uri: string,
    meta: Record<string, unknown> | undefined,
  ): Promise<ReadResourceResult> {
    const path = this.pathOf(app, uri);
    const bytes = await reading('file', () => readFile(path));
    const asked = (meta?.['openai/resource'] as { representation?: unknown } | undefined)
      ?.representation;
    const blob = asked === 'blob' || (asked !== 'text' && bytes.includes(0));
    const etag = etagOf(bytes);
    const writable = await access(path, constants.W_OK).then(
      () => true,
      () => false,
    );
    return {
      contents: [
        {
          uri,
          mimeType: mediaTypeOf(path),
          ...(blob ? { blob: bytes.toString('base64') } : { text: bytes.toString('utf8') }),
          _meta: { 'openai/resource': { etag, writable } },
        },
      ],
    };
  }

  /** Replaces an opened file's bytes, and tells the other views that
   *  subscribed to it. */
  async write(view: ViewInstance, params: ResourceWrite): Promise<ResourceWriteResult> {
    const path = this.pathOf(view.app, params.uri);
    const bytes =
      'blob' in params ? Buffer.from(params.blob, 'base64') : Buffer.from(params.text, 'utf8');
    if (bytes.length > WRITE_MAX_BYTES) return { outcome: 'too-large', maxBytes: WRITE_MAX_BYTES };
    const current = etagOf(await reading('file', () => readFile(path)));
    if (params.ifMatch !== undefined && params.ifMatch !== current) {
      return { outcome: 'conflict', etag: current };
    }
    await refusing('refused', () => atomicWrite(path, bytes));
    const etag = etagOf(bytes);
    const watched = this.watched.get(params.uri);
    if (watched) {
      watched.known = etag;
      this.tell(params.uri, watched, view.instance);
    }
    return { outcome: 'saved', etag };
  }

  /** Tells a view of every change of an opened file's bytes. The folder
   *  is watched, so a file another program replaces stays watched. */
  async subscribe(view: ViewInstance, uri: string): Promise<void> {
    const path = this.pathOf(view.app, uri);
    const held = this.watched.get(uri);
    if (held) {
      held.views.set(view.instance, view);
      return;
    }
    const name = basename(path);
    const known = await readFile(path).then(etagOf, () => null);
    const watched: Watched = {
      watcher: watch(dirname(path), (_, changed) => {
        if (changed !== null && changed !== name) return;
        if (watched.timer) clearTimeout(watched.timer);
        watched.timer = setTimeout(() => void this.changed(uri, path), SETTLE_MS);
      }),
      known,
      views: new Map([[view.instance, view]]),
      timer: null,
    };
    watched.watcher.on('error', () => this.drop(uri));
    this.watched.set(uri, watched);
  }

  unsubscribe(view: ViewInstance, uri: string): void {
    const watched = this.watched.get(uri);
    if (!watched) return;
    watched.views.delete(view.instance);
    if (watched.views.size === 0) this.drop(uri);
  }

  /** The bytes on disk moved: each subscribed view hears of it once per
   *  new ETag. */
  private async changed(uri: string, path: string): Promise<void> {
    const watched = this.watched.get(uri);
    if (!watched) return;
    watched.timer = null;
    const etag = await readFile(path).then(etagOf, () => null);
    if (etag === null || etag === watched.known) return;
    watched.known = etag;
    this.tell(uri, watched, null);
  }

  /** Sends the update notice to every subscribed view its window still
   *  hosts, but `except`; the file stops being watched once none is
   *  left. */
  private tell(uri: string, watched: Watched, except: string | null): void {
    for (const [instance, view] of watched.views) {
      if (!this.options.attachments.viewOf(view.attachment, instance)) {
        watched.views.delete(instance);
      } else if (instance !== except) {
        this.options.emit({ type: 'view.resource.updated', to: view.attachment, instance, uri });
      }
    }
    if (watched.views.size === 0) this.drop(uri);
  }

  private drop(uri: string): void {
    const watched = this.watched.get(uri);
    if (!watched) return;
    this.watched.delete(uri);
    if (watched.timer) clearTimeout(watched.timer);
    watched.watcher.close();
  }

  /** Stops every watch, as the daemon closes. */
  closeAll(): void {
    for (const uri of [...this.watched.keys()]) this.drop(uri);
  }
}
