/**
 * The view host's one bridge, served to the design system's view-host
 * page in a `<webview>` guest over a realm, under the Chromium sandbox:
 * the view it was bound to, the platform's view routes on the window's
 * attachment through the main process, and the shell that draws the
 * guest, which sends the appearance and hears the height the view takes,
 * the text it drafts and the placements it asks for.
 */
import { contextBridge, ipcRenderer } from 'electron';
import type { Content, RealmAppearance } from '@hearthscale/contract';
import type { ViewMode, ViewTarget } from '@hearthscale/ui';
import { wearAppearance } from './appearance.ts';

interface Setup {
  target: ViewTarget;
  mode: ViewMode;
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
  instance: (target: ViewTarget): Promise<{ instance: string; sizes: ViewMode[]; title: string }> =>
    ipcRenderer.invoke('hs:view:instance', target),
  call: (
    instance: string,
    name: string,
    input: Record<string, unknown>,
    activation: { label?: string } | null,
  ): Promise<{ content: Content[]; isError: boolean }> =>
    ipcRenderer.invoke('hs:view:call', instance, name, input, activation),
  asset: (instance: string, id: string): Promise<{ mediaType: string; blob: string }> =>
    ipcRenderer.invoke('hs:view:asset', instance, id),
  openLink: (url: string): Promise<void> => ipcRenderer.invoke('hs:view:open-link', url),
  message: (text: string): void => ipcRenderer.sendToHost('hs:view:message', text),
  open: (mode: ViewMode): void => ipcRenderer.sendToHost('hs:view:open', mode),
  size: (height: number): void => ipcRenderer.sendToHost('hs:view:size', height),
});

// The shell answers with the appearance and binds the guest to its view.
ipcRenderer.sendToHost('hs:view:hello');
