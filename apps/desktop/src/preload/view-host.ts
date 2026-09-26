/**
 * The view host's one bridge, served to the design system's view-host
 * page over a realm under the Chromium sandbox: the view it frames and
 * where it sits, the platform's view routes on the window's attachment
 * through the main process, the realm's composer for the text a view
 * drafts, and the part of the box that is on screen.
 */
import { contextBridge, ipcRenderer } from 'electron';
import type { Content, RealmAppearance } from '@hearthscale/contract';
import type { ViewMode, ViewTarget } from '@hearthscale/ui';
import { wearAppearance } from './appearance.ts';

/** The part of the box on screen, in the page's pixels. */
interface ViewClip {
  top: number;
  left: number;
  width: number;
  height: number;
}

const info = ipcRenderer.sendSync('hs:view:info') as {
  target: ViewTarget;
  mode: ViewMode;
  theme: 'light' | 'dark';
  origin: string;
  proxyUrl: string;
  appearance: RealmAppearance;
  clip: ViewClip;
} | null;
if (!info) throw new Error('this document is not a view host');
wearAppearance(info.appearance, '#root');

let clip = info.clip;
const clipHooks = new Set<(clip: ViewClip) => void>();
ipcRenderer.on('hs:view:clip', (_event, next: ViewClip) => {
  clip = next;
  for (const fn of clipHooks) fn(next);
});

contextBridge.exposeInMainWorld('hearthscale', {
  target: info.target,
  mode: info.mode,
  theme: info.theme,
  origin: info.origin,
  proxyUrl: info.proxyUrl,
  resource: (app: string, view: string): Promise<string> =>
    ipcRenderer.invoke('hs:view:resource', app, view),
  instance: (target: ViewTarget): Promise<{ instance: string; sizes: ViewMode[] }> =>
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
  message: (text: string): Promise<void> => ipcRenderer.invoke('hs:view:message', text),
  openLink: (url: string): Promise<void> => ipcRenderer.invoke('hs:view:open-link', url),
  displayMode: (mode: ViewMode): Promise<ViewMode> =>
    ipcRenderer.invoke('hs:view:display-mode', mode),
  size: (height: number): void => ipcRenderer.send('hs:view:size', height),
  onClip: (fn: (clip: ViewClip) => void): (() => void) => {
    clipHooks.add(fn);
    fn(clip);
    return () => clipHooks.delete(fn);
  },
});
