/**
 * The view host's one bridge, served to the design system's view-host
 * page in a `<webview>` guest over a realm, under the Chromium sandbox:
 * the view it was bound to, the platform's view routes on the window's
 * attachment through the main process, and the shell that draws the
 * guest, which sends the appearance, what the view's chips hold, its
 * app's settings and the changes of the files it watches, and hears the
 * height the view takes and the text it drafts.
 */
import { contextBridge, ipcRenderer } from 'electron';
import type {
  Content,
  ModelContextState,
  RealmAppearance,
  ResourceWrite,
  SettingValues,
} from '@hearthscale/contract';
import type { ViewDownload, ViewInstance, ViewMessage, ViewTarget } from '@hearthscale/ui';
import { wearAppearance } from './appearance.ts';

interface Setup {
  target: ViewTarget;
  origin: string;
  proxyUrl: string;
}

const setup = new Promise<Setup>((resolve) => {
  ipcRenderer.once('hs:view:setup', (_event, bound: Setup) => resolve(bound));
});

let appearance: RealmAppearance | null = null;
const appearanceHooks = new Set<(appearance: RealmAppearance) => void>();
wearAppearance('hs:view:appearance', '#root', (next) => {
  appearance = next;
  for (const fn of appearanceHooks) fn(next);
});

contextBridge.exposeInMainWorld('hearthscale', {
  setup: (): Promise<Setup> => setup,
  onAppearance: (fn: (appearance: RealmAppearance) => void): (() => void) => {
    appearanceHooks.add(fn);
    if (appearance) fn(appearance);
    return () => appearanceHooks.delete(fn);
  },
  resource: (app: string, view: string): Promise<string> =>
    ipcRenderer.invoke('hs:view:resource', app, view),
  instance: (target: ViewTarget): Promise<ViewInstance> =>
    ipcRenderer.invoke('hs:view:instance', target),
  call: (
    instance: string,
    name: string,
    input: Record<string, unknown>,
    activation: { label?: string } | null,
  ): Promise<{ content: Content[]; isError: boolean }> =>
    ipcRenderer.invoke('hs:view:call', instance, name, input, activation),
  read: (instance: string, uri: string, meta?: Record<string, unknown>): Promise<unknown> =>
    ipcRenderer.invoke('hs:view:read', instance, uri, meta),
  write: (instance: string, write: ResourceWrite): Promise<unknown> =>
    ipcRenderer.invoke('hs:view:write', instance, write),
  subscribe: (instance: string, uri: string): Promise<void> =>
    ipcRenderer.invoke('hs:view:subscribe', instance, uri),
  unsubscribe: (instance: string, uri: string): Promise<void> =>
    ipcRenderer.invoke('hs:view:unsubscribe', instance, uri),
  onResourceUpdated: (instance: string, fn: (uri: string) => void): (() => void) => {
    const listener = (_event: unknown, from: unknown, uri: string) => {
      if (from === instance) fn(uri);
    };
    ipcRenderer.on('hs:view:resource-updated', listener);
    return () => {
      ipcRenderer.off('hs:view:resource-updated', listener);
    };
  },
  context: (instance: string, update: unknown): Promise<unknown> =>
    ipcRenderer.invoke('hs:view:context', instance, update),
  onContext: (instance: string, fn: (state: ModelContextState) => void): (() => void) => {
    const listener = (_event: unknown, from: unknown, state: ModelContextState) => {
      if (from === instance) fn(state);
    };
    ipcRenderer.on('hs:view:context', listener);
    return () => {
      ipcRenderer.off('hs:view:context', listener);
    };
  },
  onSettings: (app: string, fn: (values: SettingValues) => void): (() => void) => {
    const listener = (_event: unknown, from: unknown, values: SettingValues) => {
      if (from === app) fn(values);
    };
    ipcRenderer.on('hs:view:settings', listener);
    return () => {
      ipcRenderer.off('hs:view:settings', listener);
    };
  },
  message: (instance: string, message: ViewMessage): Promise<unknown> =>
    ipcRenderer.invoke('hs:view:message', instance, message),
  draft: (text: string): void => ipcRenderer.sendToHost('hs:view:message', text),
  show: (session: string): Promise<void> => ipcRenderer.invoke('hs:view:show', session),
  download: (file: ViewDownload): Promise<boolean> => ipcRenderer.invoke('hs:view:download', file),
  openLink: (url: string): Promise<void> => ipcRenderer.invoke('hs:view:open-link', url),
  size: (height: number): void => ipcRenderer.sendToHost('hs:view:size', height),
});

// The shell answers with the appearance and binds the guest to its view.
ipcRenderer.sendToHost('hs:view:hello');
