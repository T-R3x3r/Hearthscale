/**
 * The plugin platform's shared shapes (`docs/PLATFORM.md` §7 replaces this
 * with the app contract in Slice 3).
 *
 * A plugin is a folder under the machine-shared data directory,
 * `<shared>/plugins/<id>/`, with fixed file names:
 *   manifest.json   this schema
 *   renderer.js     CommonJS; loaded into the desktop renderer, resolved
 *                   through the host `require`
 *   harness.js      CommonJS; loaded by the platform, exports
 *                   `activate(ctx)` returning `{ harnesses?: [...] }` and an
 *                   optional `deactivate()`
 *   styles.css      injected after the active theme
 *
 * Themes are the simpler sibling (`<shared>/themes/<name>/` with
 * `manifest.json` + `theme.css`) and stay outside this schema: they carry
 * no code and no capabilities, so nothing here needs to describe them.
 */

/** What the enable-time consent card shows. Every entry is a human-readable
 *  statement of the endpoint or path and why the plugin needs it. */
export interface PluginDisclosures {
  /** Remote endpoints the plugin talks to; an empty list means offline. */
  network: string[];
  /** Paths outside the Hearthscale data root the plugin touches. */
  filesOutsideDataRoot: string[];
}

/** A model the plugin needs the inference client to download and serve.
 *  Served namespaced as `plugin:<pluginId>/<id>`; never a router target. */
export interface PluginModel {
  id: string;
  url: string;
  sha256: string;
  bytes: number;
  /** The serving engine: "llama-server" or "sd". */
  engine: string;
  contextLength: number;
  /** Estimated total VRAM at load; the residency planner budgets with it. */
  vramBytes: number;
  name?: string;
  toolCallFormat?: 'native' | 'generic' | 'none';
}

/** An OpenAI-compatible cloud upstream the plugin offers. The key is never
 *  in the manifest: it is entered by the user and lives in the inference
 *  machine's OS keychain under `keyRef`. */
export interface PluginProvider {
  id: string;
  baseUrl: string;
  keyRef: string;
  /** Upstream model ids the provider serves through `/v1`. */
  models: string[];
}

export interface PluginManifest {
  /** Unique across all plugins; the folder name must match. */
  id: string;
  name: string;
  /** Semver; a release's tag must match. */
  version: string;
  description?: string;
  author?: string;
  disclosures?: PluginDisclosures;
  models?: PluginModel[];
  providers?: PluginProvider[];
}

/** One plugin as `GET /plugins` serves it. */
export interface PluginEntry {
  manifest: PluginManifest;
  enabled: boolean;
  /** Which optional files the folder actually ships. */
  hasRenderer: boolean;
  hasHarness: boolean;
  hasStyles: boolean;
}

/** Parses and validates a manifest object; throws with a human-readable
 *  reason on the first violation. */
export function parsePluginManifest(value: unknown): PluginManifest {
  const m = value as Record<string, unknown>;
  if (typeof m !== 'object' || m === null) throw new Error('manifest.json is not an object');
  for (const field of ['id', 'name', 'version'] as const) {
    if (typeof m[field] !== 'string' || !m[field]) throw new Error(`"${field}" must be a string`);
  }
  if (!/^[a-z0-9][a-z0-9-]*$/.test(m.id as string)) {
    throw new Error('"id" must be lowercase kebab-case');
  }
  return m as unknown as PluginManifest;
}
