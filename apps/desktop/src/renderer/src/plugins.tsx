/**
 * The renderer plugin runtime. Enabled plugins' `renderer.js` files arrive
 * over the session API and run here, wrapped in a function scope with a
 * host `require` that resolves exactly the modules the platform supplies:
 * `hearthscale` (the API below), `@hearthscale/ui`, `react`,
 * `react/jsx-runtime` and `react-dom`. A plugin exports `activate(api)`;
 * every registration it makes is collected and undone on disable.
 */
import * as React from 'react';
import * as ReactDom from 'react-dom';
import * as JsxRuntime from 'react/jsx-runtime';
import type { ComponentType, ReactNode } from 'react';
import * as UI from '@hearthscale/ui';
import { LOOPBACK_PORT } from '@hearthscale/contract';
import type { PluginEntry, SessionEvent } from '@hearthscale/harness';
import { disablePlugin, enablePlugin, listPlugins, pluginFile, request, subscribeEvents } from './api.ts';
import { usePanelHistory, type PanelHistory } from './panelHistory.ts';
import { registerView, type WorkspaceView } from './workspace.tsx';

/** What `require('hearthscale')` resolves to inside a plugin. */
export interface PluginApi {
  app: { surface: 'desktop' };
  /** The inference client's control API on this machine — where a
   *  provider plugin delivers its key (write-only route). */
  controlUrl: string;
  manifest: PluginEntry['manifest'];
  registerView(view: WorkspaceView): void;
  registerSettingsTab(tab: { title: string; component: ComponentType }): void;
  registerPanelView(view: { id: string; title: string; icon: ReactNode; component: ComponentType }): void;
  /** Called from a panel view's own component: declares where the pointer's
   *  back and forward buttons take it, the same way the built-in tabs do. */
  usePanelHistory(history: PanelHistory): void;
  /** How the tool's transcript chip reads; `verb` decides how loud it is. */
  registerToolChip(tool: string, chip: { name: string; verb: string }): void;
  /** An authenticated request to the session API. */
  request(path: string, init?: RequestInit): Promise<Response>;
  onEvent(listener: (event: SessionEvent) => void): void;
  storage: {
    get<T>(key: string): T | null;
    set(key: string, value: unknown): void;
  };
}

export interface SettingsTab {
  pluginId: string;
  title: string;
  component: ComponentType;
}

/** A view a plugin docks into the right panel: a launcher row that opens
 *  as a tab. The shell owns the strip, resize and expand; the plugin only
 *  supplies tab content. */
export interface PanelView {
  pluginId: string;
  id: string;
  title: string;
  icon: ReactNode;
  component: ComponentType;
}

let panelViews: PanelView[] = [];
const panelListeners = new Set<() => void>();

export function subscribePanelViews(listener: () => void): () => void {
  panelListeners.add(listener);
  return () => panelListeners.delete(listener);
}

export function getPanelViews(): PanelView[] {
  return panelViews;
}

/** Chips contributed by plugins, consulted before the built-in map. */
export const toolChips = new Map<string, { name: string; verb: string }>();

let settingsTabs: SettingsTab[] = [];
const tabListeners = new Set<() => void>();

export function subscribeSettingsTabs(listener: () => void): () => void {
  tabListeners.add(listener);
  return () => tabListeners.delete(listener);
}

export function getSettingsTabs(): SettingsTab[] {
  return settingsTabs;
}

interface RunningPlugin {
  cleanups: (() => void)[];
}

const running = new Map<string, RunningPlugin>();

/** Loads every enabled plugin; called once at startup. */
export async function bootPlugins(): Promise<void> {
  for (const entry of await listPlugins()) {
    if (entry.enabled) await load(entry);
  }
}

/** Flips a plugin on the server and mirrors it here, hot. */
export async function setPluginEnabled(id: string, enabled: boolean): Promise<PluginEntry> {
  const entry = enabled ? await enablePlugin(id) : await disablePlugin(id);
  if (enabled) await load(entry);
  else unload(id);
  return entry;
}

async function load(entry: PluginEntry): Promise<void> {
  const id = entry.manifest.id;
  if (!entry.manifest.surfaces.includes('desktop') || running.has(id)) return;
  const record: RunningPlugin = { cleanups: [] };
  running.set(id, record);
  try {
    if (entry.hasStyles) {
      const style = document.createElement('style');
      style.dataset.plugin = id;
      style.textContent = await pluginFile(id, 'styles.css');
      document.body.append(style);
      record.cleanups.push(() => style.remove());
    }
    if (entry.hasRenderer) {
      const code = await pluginFile(id, 'renderer.js');
      const api = makeApi(entry, record);
      const module = { exports: {} as { activate?: (api: PluginApi) => void } };
      const hostRequire = (name: string): unknown => {
        switch (name) {
          case 'hearthscale':
            return api;
          case '@hearthscale/ui':
            return UI;
          case 'react':
            return React;
          case 'react/jsx-runtime':
            return JsxRuntime;
          case 'react-dom':
            return ReactDom;
          default:
            throw new Error(`plugin "${id}": unknown module "${name}"`);
        }
      };
      new Function('require', 'module', 'exports', code)(hostRequire, module, module.exports);
      if (!module.exports.activate) throw new Error('renderer.js exports no activate()');
      module.exports.activate(api);
    }
  } catch (e) {
    console.warn(`plugin "${id}": ${e instanceof Error ? e.message : e}`);
    unload(id);
  }
}

function unload(id: string): void {
  const record = running.get(id);
  if (!record) return;
  running.delete(id);
  for (const cleanup of record.cleanups.reverse()) {
    try {
      cleanup();
    } catch (e) {
      console.warn(`plugin "${id}" cleanup: ${e instanceof Error ? e.message : e}`);
    }
  }
}

function makeApi(entry: PluginEntry, record: RunningPlugin): PluginApi {
  const id = entry.manifest.id;
  return {
    app: { surface: 'desktop' },
    controlUrl: `http://127.0.0.1:${LOOPBACK_PORT}`,
    manifest: entry.manifest,
    registerView(view) {
      record.cleanups.push(registerView(view));
    },
    registerSettingsTab(tab) {
      const full: SettingsTab = { pluginId: id, ...tab };
      settingsTabs = [...settingsTabs, full];
      for (const listener of tabListeners) listener();
      record.cleanups.push(() => {
        settingsTabs = settingsTabs.filter((t) => t !== full);
        for (const listener of tabListeners) listener();
      });
    },
    registerPanelView(view) {
      const full: PanelView = { pluginId: id, ...view };
      panelViews = [...panelViews, full];
      for (const listener of panelListeners) listener();
      record.cleanups.push(() => {
        panelViews = panelViews.filter((v) => v !== full);
        for (const listener of panelListeners) listener();
      });
    },
    usePanelHistory,
    registerToolChip(tool, chip) {
      toolChips.set(tool, chip);
      record.cleanups.push(() => toolChips.delete(tool));
    },
    request,
    onEvent(listener) {
      record.cleanups.push(subscribeEvents(listener));
    },
    storage: {
      get<T>(key: string): T | null {
        const raw = localStorage.getItem(`plugin:${id}:${key}`);
        return raw === null ? null : (JSON.parse(raw) as T);
      },
      set(key, value) {
        localStorage.setItem(`plugin:${id}:${key}`, JSON.stringify(value));
      },
    },
  };
}
