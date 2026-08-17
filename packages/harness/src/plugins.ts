/**
 * The plugin host: the machine-shared plugins directory as live capability.
 * It scans `<shared>/plugins/<id>/` folders, keeps the enabled set in
 * `<shared>/plugins.json`, loads each enabled plugin's harness half into
 * this process, and hands the session server what it serves to surfaces:
 * the catalog and the renderer halves.
 *
 * File anatomy and manifest schema: `PluginManifest` in
 * `@hearthscale/contract` (docs/mvp/13-extension-platform.md).
 */
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  CONTRACT_VERSION,
  parsePluginManifest,
  type PluginManifest,
} from '@hearthscale/contract';
import type { Harness, InferenceProvider } from './types.ts';

/** What a plugin's harness half receives in `activate(ctx)`. */
export interface PluginHarnessContext {
  provider: InferenceProvider;
  /** The plugin's own writable folder, `<plugin dir>/data`. */
  dataDir: string;
}

/** What the host itself needs beyond the activation context. */
export interface PluginHostOptions {
  provider: InferenceProvider;
  /** The inference client's control API; declared models are pulled
   *  through it when their plugin is enabled. */
  controlUrl: string;
}

interface HarnessModule {
  activate(ctx: PluginHarnessContext): { harnesses?: Harness[] };
  deactivate?(): void;
}

export interface PluginEntry {
  manifest: PluginManifest;
  enabled: boolean;
  /** Which optional files the folder actually ships. */
  hasRenderer: boolean;
  hasHarness: boolean;
  hasStyles: boolean;
}

interface LoadedPlugin {
  dir: string;
  entry: PluginEntry;
  module?: HarnessModule;
  harnesses: Harness[];
}

export class PluginHost {
  private plugins = new Map<string, LoadedPlugin>();
  private readonly require = createRequire(import.meta.url);

  constructor(
    private readonly sharedDir: string,
    private readonly options: PluginHostOptions,
  ) {}

  /** Reads the plugins directory and the enabled set, and loads the
   *  harness half of every enabled plugin. A folder that fails to parse
   *  or load is reported and skipped; it never blocks the rest. */
  async init(): Promise<void> {
    const dir = join(this.sharedDir, 'plugins');
    const enabled = await this.readEnabled();
    const folders = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const folder of folders.filter((f) => f.isDirectory())) {
      const pluginDir = join(dir, folder.name);
      try {
        const manifest = parsePluginManifest(
          JSON.parse(stripBom(await readFile(join(pluginDir, 'manifest.json'), 'utf8'))),
        );
        if (manifest.id !== folder.name) {
          throw new Error(`folder "${folder.name}" does not match manifest id "${manifest.id}"`);
        }
        if (manifest.minContract.split('.')[0] !== CONTRACT_VERSION.split('.')[0]) {
          throw new Error(
            `built for contract ${manifest.minContract}, this app speaks ${CONTRACT_VERSION}`,
          );
        }
        const plugin: LoadedPlugin = {
          dir: pluginDir,
          entry: {
            manifest,
            enabled: enabled.includes(manifest.id),
            hasRenderer: existsSync(join(pluginDir, 'renderer.js')),
            hasHarness: existsSync(join(pluginDir, 'harness.js')),
            hasStyles: existsSync(join(pluginDir, 'styles.css')),
          },
          harnesses: [],
        };
        this.plugins.set(manifest.id, plugin);
        if (plugin.entry.enabled) this.loadHarness(plugin);
      } catch (e) {
        console.warn(`plugin "${folder.name}": ${e instanceof Error ? e.message : e}`);
      }
    }
  }

  list(): PluginEntry[] {
    return [...this.plugins.values()].map((p) => p.entry);
  }

  /** The harnesses contributed by enabled plugins right now. */
  harnesses(): Harness[] {
    return [...this.plugins.values()].flatMap((p) => p.harnesses);
  }

  async enable(id: string): Promise<PluginEntry> {
    const plugin = this.get(id);
    if (!plugin.entry.enabled) {
      plugin.entry.enabled = true;
      this.loadHarness(plugin);
      await this.writeEnabled();
      this.pullModels(plugin);
    }
    return plugin.entry;
  }

  /** Asks the inference client to download the plugin's declared models.
   *  Fire-and-forget: progress and failures live on the control API, and
   *  a model that never arrives simply stays cold. */
  private pullModels(plugin: LoadedPlugin): void {
    for (const model of plugin.entry.manifest.models ?? []) {
      const id = `plugin:${plugin.entry.manifest.id}/${model.id}`;
      fetch(`${this.options.controlUrl}/control/pull`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id }),
      }).then(
        (res) => {
          if (!res.ok) console.warn(`pull ${id}: HTTP ${res.status}`);
        },
        (e) => console.warn(`pull ${id}: ${e instanceof Error ? e.message : e}`),
      );
    }
  }

  async disable(id: string): Promise<PluginEntry> {
    const plugin = this.get(id);
    if (plugin.entry.enabled) {
      plugin.entry.enabled = false;
      this.unloadHarness(plugin);
      await this.writeEnabled();
    }
    return plugin.entry;
  }

  /** A plugin-shipped file's content, for the server to hand to surfaces. */
  file(id: string, name: 'renderer.js' | 'styles.css'): string | null {
    const plugin = this.plugins.get(id);
    if (!plugin) return null;
    try {
      return readFileSync(join(plugin.dir, name), 'utf8');
    } catch {
      return null;
    }
  }

  private get(id: string): LoadedPlugin {
    const plugin = this.plugins.get(id);
    if (!plugin) throw new Error(`no plugin "${id}"`);
    return plugin;
  }

  private loadHarness(plugin: LoadedPlugin): void {
    if (!plugin.entry.hasHarness) return;
    try {
      const path = join(plugin.dir, 'harness.js');
      // A fresh require on every enable, so disable → enable reloads the
      // file as it is on disk now.
      delete this.require.cache[this.require.resolve(path)];
      const module = this.require(path) as HarnessModule;
      const result = module.activate({
        provider: this.options.provider,
        dataDir: join(plugin.dir, 'data'),
      });
      plugin.module = module;
      plugin.harnesses = result.harnesses ?? [];
    } catch (e) {
      console.warn(
        `plugin "${plugin.entry.manifest.id}" harness: ${e instanceof Error ? e.message : e}`,
      );
      plugin.harnesses = [];
    }
  }

  private unloadHarness(plugin: LoadedPlugin): void {
    try {
      plugin.module?.deactivate?.();
    } catch (e) {
      console.warn(
        `plugin "${plugin.entry.manifest.id}" deactivate: ${e instanceof Error ? e.message : e}`,
      );
    }
    plugin.module = undefined;
    plugin.harnesses = [];
  }

  private async readEnabled(): Promise<string[]> {
    try {
      const parsed: unknown = JSON.parse(
        stripBom(await readFile(join(this.sharedDir, 'plugins.json'), 'utf8')),
      );
      const enabled = (parsed as { enabled?: unknown }).enabled;
      return Array.isArray(enabled) ? enabled.filter((e) => typeof e === 'string') : [];
    } catch {
      return [];
    }
  }

  private async writeEnabled(): Promise<void> {
    const enabled = [...this.plugins.values()]
      .filter((p) => p.entry.enabled)
      .map((p) => p.entry.manifest.id);
    await writeFile(
      join(this.sharedDir, 'plugins.json'),
      JSON.stringify({ enabled }, null, 2),
    );
  }
}

/** A byte-order mark (an outside editor's, typically) is not content. */
function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}
