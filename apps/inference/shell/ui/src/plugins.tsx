/**
 * The shell's plugin runtime: the inference-surface twin of the desktop
 * renderer's. Enabled plugins whose manifest names the "inference" surface
 * load from hearthd's /local plane and run through the same host `require`
 * (`hearthscale`, `@hearthscale/ui`, `react`, `react/jsx-runtime`,
 * `react-dom`). The shell is a single dashboard, so the one registration
 * surface is a panel rendered under the dashboard's own sections.
 */
import * as React from 'react';
import * as ReactDom from 'react-dom';
import * as JsxRuntime from 'react/jsx-runtime';
import { useSyncExternalStore, type ComponentType } from 'react';
import * as UI from '@hearthscale/ui';

const BASE = 'http://127.0.0.1:7283';

/** What `require('hearthscale')` resolves to inside a shell plugin. */
export interface ShellPluginApi {
  app: { surface: 'inference' };
  /** The inference client's control API on this machine. */
  controlUrl: string;
  manifest: Record<string, unknown>;
  registerPanel(panel: { title: string; component: ComponentType }): void;
}

export interface PluginPanel {
  pluginId: string;
  title: string;
  component: ComponentType;
}

let panels: PluginPanel[] = [];
const listeners = new Set<() => void>();

export function subscribePanels(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPanels(): PluginPanel[] {
  return panels;
}

interface CatalogEntry {
  manifest: { id: string; surfaces?: string[] };
  enabled: boolean;
  hasRenderer: boolean;
  hasStyles: boolean;
}

/** Loads every enabled inference-surface plugin; called once at startup. */
export async function bootPlugins(): Promise<void> {
  let catalog: CatalogEntry[];
  try {
    catalog = (await (await fetch(`${BASE}/local/plugins`)).json()) as CatalogEntry[];
  } catch {
    return;
  }
  for (const entry of catalog) {
    if (!entry.enabled || !entry.manifest.surfaces?.includes('inference')) continue;
    const id = entry.manifest.id;
    try {
      if (entry.hasStyles) {
        const style = document.createElement('style');
        style.dataset.plugin = id;
        style.textContent = await (await fetch(`${BASE}/local/plugins/${id}/styles.css`)).text();
        document.body.append(style);
      }
      if (entry.hasRenderer) {
        const code = await (await fetch(`${BASE}/local/plugins/${id}/renderer.js`)).text();
        const api: ShellPluginApi = {
          app: { surface: 'inference' },
          controlUrl: BASE,
          manifest: entry.manifest,
          registerPanel(panel) {
            panels = [...panels, { pluginId: id, ...panel }];
            for (const listener of listeners) listener();
          },
        };
        const module = { exports: {} as { activate?: (api: ShellPluginApi) => void } };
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
    }
  }
}

/** The dashboard section that hosts every plugin-registered panel. */
export function PluginPanels() {
  const list = useSyncExternalStore(subscribePanels, getPanels);
  if (list.length === 0) return null;
  return (
    <>
      {list.map((panel) => (
        <section key={`${panel.pluginId}:${panel.title}`} style={{ marginTop: 26 }}>
          <UI.SectionLabel>{panel.title}</UI.SectionLabel>
          <panel.component />
        </section>
      ))}
    </>
  );
}
