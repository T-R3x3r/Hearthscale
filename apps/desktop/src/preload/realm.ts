/**
 * The realm's one bridge, served to an app's page in a `<webview>` guest
 * under the Chromium sandbox: the client of the session API over the main
 * process, which holds the realm token and attributes every call by this
 * guest's `webContents`; the shell's picker, navigation and panels. The
 * shell that draws the guest sends the slot to draw, the appearance to
 * wear, the app's level and what hosted views ask of the chat, and hears
 * the page's session, the boxes its chat keeps for views, where its
 * composer is and its chat's records. The page's own module gets the
 * client the realm document builds from this.
 */
import { contextBridge, ipcRenderer, webFrame, webUtils } from 'electron';
import type {
  CompletionDelta,
  CompletionRequest,
  ComposerTarget,
  Job,
  JobInput,
  JobKind,
  Mount,
  PermissionLevel,
  PlatformEvent,
  RealmSlot,
  SessionEvent,
  UserPart,
} from '@hearthscale/contract';
import type { ViewPlacement, ViewTarget } from '@hearthscale/ui';
import {
  ClientError,
  checkAnswer,
  connect,
  type ErrorCode,
  type Transport,
} from '@hearthscale/client';
import type { StreamOpened } from '../main/daemon.ts';
import { attacher } from '../shared/attach.ts';
import { wearAppearance } from './appearance.ts';

/** One frame of a streamed answer relayed from the main process. */
type StreamFrame = { chunk: Uint8Array } | { end: true } | { error: string };

const info = ipcRenderer.sendSync('hs:realm:info') as {
  app: { id: string; name: string; version: string };
} | null;
if (!info) throw new Error('this document is not a realm');
const appId = info.app.id;

wearAppearance('hs:realm:appearance', '.hs-realm');

// ---- The client over the main process -----------------------------------

const streams = new Map<
  string,
  { push(chunk: Uint8Array): void; end(): void; fail(reason: string): void }
>();
ipcRenderer.on('hs:platform:stream', (_event, id: string, frame: StreamFrame) => {
  const held = streams.get(id);
  if (!held) return;
  if ('chunk' in frame) held.push(frame.chunk);
  else if ('end' in frame) held.end();
  else held.fail(frame.error);
});

function stream(id: string): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      streams.set(id, {
        push: (chunk) => controller.enqueue(chunk),
        end: () => {
          streams.delete(id);
          controller.close();
        },
        fail: (reason) => {
          streams.delete(id);
          controller.error(new Error(reason));
        },
      });
    },
    cancel() {
      streams.delete(id);
      ipcRenderer.send('hs:platform:stream-abort', id);
    },
  });
}

const transport: Transport = {
  request: (method, path, body) => ipcRenderer.invoke('hs:platform:request', method, path, body),
  upload: (path, bytes, mediaType) =>
    ipcRenderer.invoke('hs:platform:upload', path, bytes, mediaType),
  async stream(method, path, body, signal) {
    const id = crypto.randomUUID();
    const readable = stream(id);
    const opened = (await ipcRenderer.invoke(
      'hs:platform:stream-open',
      id,
      method,
      path,
      body,
    )) as StreamOpened;
    if ('refused' in opened) {
      streams.delete(id);
      throw new ClientError(
        opened.refused.code as ErrorCode,
        opened.refused.message,
        opened.refused.status,
        {},
      );
    }
    signal.addEventListener('abort', () => void readable.cancel().catch(() => {}), { once: true });
    return readable;
  },
};
const client = connect({ transport });

/** One event stream for the page, opened on the first listener; the
 *  daemon filters it to this app. The chat hears every frame; the page
 *  hears its app's events and its jobs. */
const eventHooks = new Map<string, Set<(data: unknown) => void>>();
const jobHooks = new Set<(job: Job) => void>();
const streamHooks = new Set<(event: PlatformEvent) => void>();
let following = false;
const follow = () => {
  if (following) return;
  following = true;
  void (async () => {
    const controller = new AbortController();
    let after = 0;
    try {
      after = (await client.hello()).seq;
    } catch {
      after = 0;
    }
    for await (const event of client.events(after, controller.signal)) {
      for (const fn of streamHooks) fn(event);
      if (event.type === 'job.progress') {
        for (const fn of jobHooks) fn(event.job);
        continue;
      }
      if (event.type !== 'app.event') continue;
      for (const fn of eventHooks.get(event.name) ?? []) fn(event.data);
      for (const fn of eventHooks.get('*') ?? []) fn(event.data);
    }
  })();
};

const mediaTypeOf = async (asset: string): Promise<string> => {
  const id = crypto.randomUUID();
  const opened = (await ipcRenderer.invoke(
    'hs:platform:stream-open',
    id,
    'HEAD',
    `/assets/${asset}`,
  )) as StreamOpened;
  if ('refused' in opened) throw new Error(opened.refused.message);
  ipcRenderer.send('hs:platform:stream-abort', id);
  return opened.mediaType ?? 'application/octet-stream';
};

const textParts = (text: string): UserPart[] => [{ kind: 'text', text }];

/** How many files and folders `@` lists. */
const FIND_LIMIT = 50;

// ---- What the shell hands the chat this page mounts -----------------------

/** Text a hosted view drafted, for the composer. */
const draftHooks = new Set<(text: string) => void>();
ipcRenderer.on('hs:realm:composer-draft', (_event, text: string) => {
  for (const fn of draftHooks) fn(text);
});
const draft = (fn: (text: string) => void): (() => void) => {
  draftHooks.add(fn);
  return () => draftHooks.delete(fn);
};

/** The height a view the shell lays over the chat asked for. */
const sizeHooks = new Set<(call: string, height: number) => void>();
ipcRenderer.on('hs:realm:view-size', (_event, call: string, height: number) => {
  for (const fn of sizeHooks) fn(call, height);
});

/** A picture of the chat, fetched on this realm's token and kept as a
 *  blob of this document. */
const assetUrl = async (id: string): Promise<string> => {
  const [bytes, mediaType] = await Promise.all([
    client.assets.bytes(id, new AbortController().signal),
    mediaTypeOf(id),
  ]);
  return URL.createObjectURL(new Blob([bytes as BlobPart], { type: mediaType }));
};

/** The boxes the chat keeps for views, in the page's pixels at its zoom,
 *  so the shell draws its hosts over them. */
const viewHost = {
  place: (target: ViewTarget, placement: ViewPlacement | null): void => {
    ipcRenderer.sendToHost('hs:realm:view-place', {
      target,
      zoom: webFrame.getZoomFactor(),
      placement,
    });
  },
  drop: (target: ViewTarget): void => {
    ipcRenderer.sendToHost('hs:realm:view-drop', { session: target.session, call: target.call });
  },
  onSize: (fn: (call: string, height: number) => void): (() => void) => {
    sizeHooks.add(fn);
    return () => sizeHooks.delete(fn);
  },
};

/** A rectangle in the page's own pixels. */
interface PageRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A rectangle with the zoom it was measured at, for the shell. */
const measured = (at: PageRect) => ({ rect: at, zoom: webFrame.getZoomFactor() });

/** Files reach the chat only as the `File` of a real drop or paste, whose
 *  path this bridge resolves, or from the shell's picker; a path the page
 *  names never reaches the platform. What was chosen before the
 *  conversation exists is held here, by a reference the page cannot turn
 *  into a path. */
const files = attacher({
  attachFile: (session, path) => client.sessions.attachFile(session, path),
  uploadFile: (session, path) => ipcRenderer.invoke('hs:platform:upload-file', path, session),
  uploadBytes: async (session, file) =>
    client.assets.upload(session, file.name, file.type, new Uint8Array(await file.arrayBuffer())),
  stat: (path) => ipcRenderer.invoke('hs:file-stat', path),
  pictureOf: (path) => ipcRenderer.invoke('hs:file-picture', path),
  pathOf: (file) => webUtils.getPathForFile(file) || null,
  pickFiles: () => ipcRenderer.invoke('hs:pick-files'),
  lasting: false,
});

/** The chat's records, which the shell keeps, read by a numbered request. */
let reading = 0;
const reads = new Map<number, (record: unknown) => void>();
ipcRenderer.on('hs:realm:record', (_event, id: number, record: unknown) => {
  reads.get(id)?.(record);
  reads.delete(id);
});
const records = {
  read: (key: string): Promise<unknown> =>
    new Promise((resolve) => {
      reading += 1;
      reads.set(reading, resolve);
      ipcRenderer.sendToHost('hs:realm:record-read', reading, key);
    }),
  write: (key: string, record: unknown): void => {
    ipcRenderer.sendToHost('hs:realm:record-write', key, record);
  },
};

/** The app's level as the shell last sent it. */
let level: PermissionLevel | null = null;
const levelHooks = new Set<(level: PermissionLevel) => void>();
ipcRenderer.on('hs:realm:level', (_event, next: PermissionLevel) => {
  level = next;
  for (const fn of levelHooks) fn(next);
});
const levels = {
  watch: (fn: (level: PermissionLevel) => void): (() => void) => {
    levelHooks.add(fn);
    if (level) fn(level);
    return () => levelHooks.delete(fn);
  },
  menu: (at: PageRect): void => {
    ipcRenderer.sendToHost('hs:realm:level-menu', measured(at));
  },
};

/** What waits docked on the page's composer: a request, the agent's
 *  question, or nothing. */
let docked: 'request' | 'question' | null = null;
const dockHooks = new Set<(waiting: 'request' | 'question' | null) => void>();
ipcRenderer.on('hs:realm:asks-docked', (_event, waiting: 'request' | 'question' | null) => {
  docked = waiting;
  for (const fn of dockHooks) fn(waiting);
});
const asks = {
  anchor: (at: PageRect | null): void => {
    ipcRenderer.sendToHost('hs:realm:asks-anchor', at && measured(at));
  },
  docked: (fn: (waiting: 'request' | 'question' | null) => void): (() => void) => {
    dockHooks.add(fn);
    fn(docked);
    return () => dockHooks.delete(fn);
  },
  answer: (text: string): void => {
    ipcRenderer.sendToHost('hs:realm:asks-answer', text);
  },
};

contextBridge.exposeInMainWorld('hearthscale', {
  app: info.app,

  chat: {
    source: {
      entries: (id: string, path: 'leaf' | 'all') =>
        client.sessions.entries(id, path === 'leaf' ? { path: 'leaf' } : {}),
      events: (fn: (event: PlatformEvent) => void): (() => void) => {
        streamHooks.add(fn);
        follow();
        return () => streamHooks.delete(fn);
      },
      post: (id: string, event: SessionEvent) => client.sessions.post(id, event),
      stopCell: (id: string, cell: number) => client.sessions.stopCell(id, cell),
      stopProcess: (id: string, process: number) => client.sessions.stopProcess(id, process),
      leaf: (id: string, to: string | null, expectedLeaf: string | null) =>
        client.sessions.leaf(id, { to, expectedLeaf }),
      assetUrl,
      describe: (session: string, asset: string) => client.assets.describe(asset, session),
      capabilities: () => client.capabilities.list(appId),
      children: (session: string) => client.sessions.list({ spawnedBy: session }),
      openLink: (url: string): void => {
        ipcRenderer.sendToHost('hs:realm:open-link', url);
      },
      fileIcon: (path: string): Promise<string | null> => ipcRenderer.invoke('hs:file-icon', path),
      fork: async (session: string, entry: string) =>
        (await client.sessions.fork(session, entry)).id,
      views: { kind: 'slot', host: viewHost },
      skills: (target: ComposerTarget) => client.skills.of(target),
      findFiles: (target: ComposerTarget, query: string) =>
        client.fs.find(target, query, FIND_LIMIT),
      roots: async (session: string) => (await client.sessions.get(session)).roots,
      pickFiles: files.pickFiles,
      takeFiles: files.takeFiles,
      attachHeld: files.attachHeld,
    },
    create: async (): Promise<string> => (await client.sessions.create({ app: appId })).id,
    draft,
    opened: (session: string | null): void => {
      ipcRenderer.sendToHost('hs:realm:session', session);
    },
    records,
    levels,
    asks,
  },
  composer: { draft },

  invoke: async (method: string, params?: unknown): Promise<unknown> => {
    const answer = await transport.request('POST', `/apps/${appId}/invoke`, {
      method,
      params: params ?? null,
    });
    if (answer.status >= 300) {
      const body = answer.body as { message?: string } | null;
      throw new Error(body?.message ?? `invoke answered HTTP ${answer.status}`);
    }
    return (answer.body as { value: unknown }).value;
  },

  sessions: {
    list: () => client.sessions.list({ app: appId }),
    open: (id: string) => client.sessions.get(id),
    create: (body: { title?: string; message?: string }) =>
      client.sessions.create({
        app: appId,
        ...(body.title && { title: body.title }),
        ...(body.message && { message: { parts: textParts(body.message) } }),
      }),
    send: async (id: string, text: string) => {
      await client.sessions.post(id, { type: 'user.message', parts: textParts(text) });
    },
    entries: (id: string) => client.sessions.entries(id),
  },

  events: (name: string, fn: (data: unknown) => void): (() => void) => {
    const set = eventHooks.get(name) ?? new Set();
    set.add(fn);
    eventHooks.set(name, set);
    follow();
    return () => set.delete(fn);
  },

  assets: {
    get: async (id: string) => ({
      bytes: await client.assets.bytes(id, new AbortController().signal),
      mediaType: await mediaTypeOf(id),
    }),
    put: async (bytes: Uint8Array, mediaType: string, name?: string) => {
      const path = `/assets${name ? `?name=${encodeURIComponent(name)}` : ''}`;
      const answer = await transport.upload(path, bytes, mediaType);
      checkAnswer(answer, path);
      return (answer.body as { id: string }).id;
    },
    release: async (id: string) => {
      const path = `/assets/${id}/release`;
      checkAnswer(await transport.request('POST', path), path);
    },
  },

  roots: {
    list: async (): Promise<Mount[]> => (await client.apps.environment(appId)).mounts,
    request: (purpose: string, mode: 'read' | 'read-write'): Promise<Mount | null> =>
      ipcRenderer.invoke('hs:realm:pick-root', purpose, mode),
  },

  storage: {
    get: (key: string): unknown => {
      const raw = localStorage.getItem(key);
      return raw === null ? null : (JSON.parse(raw) as unknown);
    },
    set: (key: string, value: unknown): void => {
      localStorage.setItem(key, JSON.stringify(value));
    },
    remote: {
      get: async (key: string): Promise<unknown> => {
        const path = `/apps/${appId}/store/${encodeURIComponent(key)}`;
        const answer = await transport.request('GET', path);
        checkAnswer(answer, path);
        return (answer.body as { value?: unknown } | null)?.value ?? null;
      },
      set: async (key: string, value: unknown): Promise<void> => {
        const path = `/apps/${appId}/store/${encodeURIComponent(key)}`;
        checkAnswer(await transport.request('PUT', path, { value }), path);
      },
    },
  },

  /** A session opens in the shell; a page opens in the browser only from
   *  a click, which the activation check proves. */
  open: (target: { session: string } | { url: string }): Promise<void> => {
    if ('url' in target && !navigator.userActivation.isActive) {
      return Promise.reject(new Error('a page opens only from the person’s own click'));
    }
    return ipcRenderer.invoke('hs:realm:open', target);
  },

  terminals: {
    open: (body: { id: string; cwd: string; cols: number; rows: number }) =>
      client.terminals.open({ ...body, app: appId }),
    stream: (id: string, onFrame: (frame: unknown) => void, onGone: () => void) => {
      const controller = new AbortController();
      void (async () => {
        // A stream the daemon ends, or a terminal it no longer holds, is
        // the shell gone.
        try {
          for await (const frame of client.terminals.stream(id, controller.signal)) onFrame(frame);
          if (!controller.signal.aborted) onGone();
        } catch (e) {
          if (e instanceof ClientError && e.status === 404) onGone();
        }
      })();
      return () => controller.abort();
    },
    write: (id: string, data: string) => client.terminals.write(id, data),
    resize: (id: string, cols: number, rows: number) => client.terminals.resize(id, cols, rows),
    close: (id: string) => client.terminals.close(id),
  },

  models: {
    complete: (
      request: CompletionRequest,
      onDelta: (delta: CompletionDelta) => void,
    ): (() => void) => {
      const controller = new AbortController();
      void (async () => {
        try {
          for await (const delta of client.models.complete(request, controller.signal))
            onDelta(delta);
        } catch (e) {
          if (!controller.signal.aborted)
            onDelta({
              done: true,
              stop: 'error',
              error: e instanceof Error ? e.message : String(e),
            });
        }
      })();
      return () => controller.abort();
    },
  },

  jobs: {
    submit: (kind: JobKind, input: JobInput) => client.jobs.submit({ kind, input, app: appId }),
    get: (id: string) => client.jobs.get(id),
    cancel: (id: string) => client.jobs.cancel(id),
    watch: (fn: (job: Job) => void): (() => void) => {
      jobHooks.add(fn);
      follow();
      return () => jobHooks.delete(fn);
    },
  },

  panels: {
    open: (o: { id: string; key?: string; title?: string }): Promise<void> =>
      ipcRenderer.invoke('hs:realm:panel', 'open', o),
    close: (o: { id: string; key?: string }): Promise<void> =>
      ipcRenderer.invoke('hs:realm:panel', 'close', o),
  },

  onSlot: (fn: (slot: RealmSlot) => void): void => {
    ipcRenderer.on('hs:realm:slot', (_event, slot: RealmSlot) => fn(slot));
  },

  ready: (): void => ipcRenderer.sendToHost('hs:realm:ready'),
});

// The shell answers with the appearance to wear before the page's module
// has drawn anything.
ipcRenderer.sendToHost('hs:realm:hello');

export type { PlatformEvent };
