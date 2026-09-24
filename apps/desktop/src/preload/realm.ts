/**
 * The realm's one bridge, served to an app's page under the Chromium
 * sandbox: the client of the session API over the main process, which
 * holds the realm token and attributes every call by this guest's
 * `webContents`; the shell's picker, navigation and panels; the slot the
 * shell asks the page to draw; and the appearance the shell wears. The
 * page's own module gets the client the realm document builds from this.
 */
import { contextBridge, ipcRenderer, webFrame } from 'electron';
import type {
  CompletionDelta,
  CompletionRequest,
  Job,
  JobInput,
  JobKind,
  Mount,
  PlatformEvent,
  RealmAppearance,
  RealmSlot,
  UserPart,
} from '@hearthscale/contract';
import { ClientError, connect, type ErrorCode, type Transport } from '@hearthscale/client';
import type { StreamOpened } from '../main/daemon.ts';

/** One frame of a streamed answer relayed from the main process. */
type StreamFrame = { chunk: Uint8Array } | { end: true } | { error: string };

const info = ipcRenderer.sendSync('hs:realm:info') as {
  app: { id: string; name: string; version: string };
  appearance: RealmAppearance;
} | null;
if (!info) throw new Error('this document is not a realm');
const appId = info.app.id;

// ---- The appearance -------------------------------------------------------

let appearance = info.appearance;
let sheet: HTMLStyleElement | null = null;
let preferences: CSSStyleDeclaration | null = null;
const applyAppearance = () => {
  const root = document.getElementById('root');
  if (!root) return;
  document.documentElement.dataset.theme = appearance.scheme;
  root.dataset.theme = appearance.scheme;
  if (!sheet) {
    sheet = document.createElement('style');
    document.head.append(sheet);
  }
  sheet.textContent = `@layer hs.theme { ${appearance.theme} } @layer hs.colourway { ${appearance.colourway} } ${appearance.fontFaces}`;
  if (!preferences) {
    const preferenceSheet = document.createElement('style');
    preferenceSheet.textContent = '.hs-realm {}';
    document.head.append(preferenceSheet);
    preferences = (preferenceSheet.sheet!.cssRules[0] as CSSStyleRule).style;
  }
  preferences.setProperty('--gs', String(appearance.glass));
  preferences.setProperty('--chat-size', `${appearance.chatSize}px`);
  if (appearance.fontApp) preferences.setProperty('--font-app', appearance.fontApp);
  else preferences.removeProperty('--font-app');
  if (appearance.fontMono) preferences.setProperty('--font-mono', appearance.fontMono);
  else preferences.removeProperty('--font-mono');
  webFrame.setZoomFactor(appearance.zoom);
};
document.addEventListener('DOMContentLoaded', applyAppearance, { once: true });
ipcRenderer.on('hs:realm:appearance', (_event, next: RealmAppearance) => {
  appearance = next;
  applyAppearance();
});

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
    const opened = (await ipcRenderer.invoke(
      'hs:platform:stream-open',
      method,
      path,
      body,
    )) as StreamOpened;
    if ('refused' in opened) {
      throw new ClientError(
        opened.refused.code as ErrorCode,
        opened.refused.message,
        opened.refused.status,
        {},
      );
    }
    const readable = stream(opened.id);
    signal.addEventListener('abort', () => void readable.cancel().catch(() => {}), { once: true });
    return readable;
  },
};
const client = connect({ transport });

/** One event stream for the page, opened on the first listener; the
 *  daemon filters it to this app. */
const eventHooks = new Map<string, Set<(data: unknown) => void>>();
const jobHooks = new Set<(job: Job) => void>();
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

const mediaTypeOf = async (id: string): Promise<string> => {
  const opened = (await ipcRenderer.invoke(
    'hs:platform:stream-open',
    'HEAD',
    `/assets/${id}`,
  )) as StreamOpened;
  if ('refused' in opened) throw new Error(opened.refused.message);
  ipcRenderer.send('hs:platform:stream-abort', opened.id);
  return opened.mediaType ?? 'application/octet-stream';
};

const textParts = (text: string): UserPart[] => [{ kind: 'text', text }];

contextBridge.exposeInMainWorld('hearthscale', {
  app: info.app,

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
      if (answer.status >= 300) {
        const body = answer.body as { message?: string } | null;
        throw new Error(body?.message ?? `the upload answered HTTP ${answer.status}`);
      }
      return (answer.body as { id: string }).id;
    },
    release: async (id: string) => {
      await transport.request('POST', `/assets/${id}/release`);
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
        const answer = await transport.request(
          'GET',
          `/apps/${appId}/store/${encodeURIComponent(key)}`,
        );
        return (answer.body as { value?: unknown } | null)?.value ?? null;
      },
      set: async (key: string, value: unknown): Promise<void> => {
        await transport.request('PUT', `/apps/${appId}/store/${encodeURIComponent(key)}`, {
          value,
        });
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
        try {
          for await (const frame of client.terminals.stream(id, controller.signal)) onFrame(frame);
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

  ready: (): void => ipcRenderer.send('hs:realm:ready'),
});

export type { PlatformEvent };
