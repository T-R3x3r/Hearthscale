/**
 * `hearthscale import <dir>`: writes the `app.json` that makes an OpenAI
 * app's folder a Hearthscale app, and changes no other file in it. The
 * plugin's manifest, `plugin.json` or `.codex-plugin/plugin.json`, gives
 * the names, the icon, the examples and the skills; its MCP servers become
 * the app's `mcp`. Each server runs once, as the platform runs a bundled
 * server: under Node's permission model, reading the folder, in a home of
 * its own. The tools it lists, their `openai/ui` entrypoints and the
 * `_meta.ui` of their views give the surfaces, the `@` search, the network
 * hosts and the device permissions. A key with no Hearthscale counterpart
 * is printed with the reason, and nothing stands in for it.
 */
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, posix } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  StdioClientTransport,
  getDefaultEnvironment,
} from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import {
  CATEGORIES,
  MANIFEST_API,
  PLACEMENTS,
  packageProblems,
  parseManifest,
  type Category,
  type McpServerDeclaration,
  type PackageFiles,
  type Placement,
  type Schemed,
  type SurfaceDeclaration,
  type ViewPermission,
} from '@hearthscale/contract';
import { CONNECT_TIMEOUT_MS } from '../connectors/server.ts';

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const objectAt = (value: unknown, key: string): Json | undefined =>
  isObject(value) && isObject(value[key]) ? value[key] : undefined;
const textOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;
const textsOf = (value: unknown): string[] =>
  Array.isArray(value) ? value.flatMap((v) => textOf(v) ?? []) : [];

/** The reason for a key Hearthscale has no field or behaviour for. */
const NO_COUNTERPART = 'Hearthscale has no counterpart for this key';

/** Where a view the model opens shows first. */
const INLINE_FIRST =
  'a view the model opens shows inline first; the person or the view moves it into a tab';

/** The MIME type of an MCP Apps view document. */
const VIEW_MIME = 'text/html;profile=mcp-app';

/** The manifest keys this command reads. */
const MANIFEST_KEYS = new Set([
  '$schema',
  'name',
  'version',
  'description',
  'author',
  'license',
  'skills',
  'mcpServers',
  'interface',
  'extensions',
]);

/** Why each plugin key that maps to nothing maps to nothing. */
const UNMAPPED: Record<string, string> = {
  homepage: 'the Marketplace links the repository a release comes from',
  repository: 'the Marketplace links the repository a release comes from',
  keywords: 'a listing is found by its name, its description and its categories',
  apps: 'it maps connectors registered with ChatGPT; an app reaches MCP servers through "mcp" alone',
  hooks: 'Hearthscale runs no lifecycle hooks of a package',
  onboardingSkill:
    'Hearthscale runs no skill when an app is installed; the skill stays one of the skills the app offers',
  longDescription: "the Marketplace shows the repository's README.md as the long text",
  composerIcon: "the composer shows no app's icon",
  brandColor: "an app wears the person's theme and colourway, and has no colour of its own",
  capabilities: 'the consent facts of the app say what it does',
  websiteURL: 'the Marketplace links the repository a release comes from',
  privacyPolicyURL: 'the Marketplace links the repository a release comes from',
  termsOfServiceURL: 'the Marketplace links the repository a release comes from',
  screenshots: "the Marketplace shows the pictures in the repository's screenshots/ folder",
};

/** The `interface` keys this command maps. */
const INTERFACE_KEYS = new Set([
  'displayName',
  'shortDescription',
  'developerName',
  'category',
  'defaultPrompt',
  'logo',
  'logoDark',
]);

/** MCP Apps' device permissions, by the names `app.json` gives them. */
const PERMISSIONS: Record<string, ViewPermission> = {
  camera: 'camera',
  microphone: 'microphone',
  geolocation: 'geolocation',
  clipboardWrite: 'clipboard-write',
};

/** The fields of a view's `_meta.ui.csp`, each a list of origins. */
const CSP_FIELDS = new Set(['connectDomains', 'resourceDomains', 'frameDomains', 'baseUriDomains']);

/** The keys that map to nothing, each with its reason and the tools,
 *  views or servers that carry it, so a key many tools carry reads as one
 *  line. */
class Notes {
  private readonly held = new Map<string, { key: string; why: string; at: Set<string> }>();

  add(key: string, why: string, at?: string): void {
    const id = `${key}\0${why}`;
    const note = this.held.get(id) ?? { key, why, at: new Set<string>() };
    if (at !== undefined) note.at.add(at);
    this.held.set(id, note);
  }

  lines(): string[] {
    return [...this.held.values()].map(
      ({ key, why, at }) => `${key}${at.size > 0 ? ` (${[...at].join(', ')})` : ''}: ${why}`,
    );
  }
}

/** The plugin's manifest and the block of OpenAI's own keys. */
interface Plugin {
  file: string;
  manifest: Json;
  openai: Json;
}

/** One MCP server of the plugin as the app declares it, and how this
 *  command reaches it once. */
interface ServerSpec {
  name: string;
  declaration: McpServerDeclaration;
  open(home: string, folder: string): Transport;
}

/** What one server answered. */
interface Served {
  spec: ServerSpec;
  capabilities: Json;
  tools: Tool[];
  /** Each `ui://` view: its `_meta`, the read's over the listing's, and
   *  its document. */
  views: Map<string, { meta: Json; document: string }>;
}

/** A path the plugin names, as a path inside its folder with forward
 *  slashes and no leading `./`; null for one that leaves the folder. */
function inside(path: string): string | null {
  const normal = posix.normalize(path.replace(/\\/g, '/')).replace(/\/+$/, '');
  if (normal === '..' || normal.startsWith('../') || normal.startsWith('/')) return null;
  if (/^[a-zA-Z]:/.test(normal)) return null;
  return normal === '.' ? '' : normal;
}

/** A path the plugin names in a field, inside its folder. */
function pathAt(value: unknown): string | null {
  const text = textOf(value);
  return text === undefined ? null : inside(text);
}

/** Whether an app shows a picture: `icon.svg`, `icon.png` or a file under
 *  `assets/`. */
const shown = (path: string) =>
  path === 'icon.svg' || path === 'icon.png' || path.startsWith('assets/');

async function readJson(path: string): Promise<Json | null> {
  if (!existsSync(path)) return null;
  const value: unknown = JSON.parse(await readFile(path, 'utf8'));
  if (!isObject(value)) throw new Error(`${path} is not a JSON object`);
  return value;
}

/** The manifest: the portable `plugin.json`, else `.codex-plugin/plugin.json`.
 *  OpenAI's keys are the portable manifest's `extensions["com.openai"]`;
 *  without it, the `.codex-plugin` manifest supplies them, with
 *  `interface`, `apps` and `hooks` at its top level. */
async function readPlugin(dir: string): Promise<Plugin> {
  const portable = await readJson(join(dir, 'plugin.json'));
  const codex = await readJson(join(dir, '.codex-plugin', 'plugin.json'));
  const manifest = portable ?? codex;
  if (!manifest) throw new Error(`${dir} holds no plugin.json and no .codex-plugin/plugin.json`);
  const overlay = codex && {
    ...Object.fromEntries(
      ['interface', 'apps', 'hooks'].flatMap((key) =>
        codex[key] === undefined ? [] : [[key, codex[key]]],
      ),
    ),
    ...objectAt(codex.extensions, 'com.openai'),
  };
  const openai = objectAt(portable?.extensions, 'com.openai') ?? overlay ?? {};
  return { file: portable ? 'plugin.json' : '.codex-plugin/plugin.json', manifest, openai };
}

/** The notes on the manifest's own keys and its `interface`. */
function manifestNotes({ manifest, openai }: Plugin, iface: Json, notes: Notes): void {
  for (const key of Object.keys(manifest)) {
    if (MANIFEST_KEYS.has(key)) continue;
    notes.add(key, UNMAPPED[key] ?? NO_COUNTERPART);
  }
  for (const key of Object.keys(objectAt(manifest, 'extensions') ?? {})) {
    if (key !== 'com.openai') notes.add(`extensions["${key}"]`, NO_COUNTERPART);
  }
  for (const key of Object.keys(openai)) {
    if (key !== 'interface') notes.add(key, UNMAPPED[key] ?? NO_COUNTERPART);
  }
  for (const key of Object.keys(iface)) {
    if (!INTERFACE_KEYS.has(key)) notes.add(`interface.${key}`, UNMAPPED[key] ?? NO_COUNTERPART);
  }
}

/** The plugin's MCP servers by name: the file or the object its manifest
 *  names in `mcpServers`, else `mcp.json`, else `.mcp.json`. */
async function serverEntries(dir: string, manifest: Json): Promise<[string, Json][]> {
  const named = manifest.mcpServers;
  let file: Json | null;
  if (typeof named === 'string') {
    const path = inside(named);
    if (path === null) throw new Error(`"mcpServers" names ${named}, which leaves the folder`);
    file = await readJson(join(dir, path));
    if (!file) throw new Error(`"mcpServers" names ${named}, which is not in the folder`);
  } else if (isObject(named)) {
    file = { mcpServers: named };
  } else {
    file = (await readJson(join(dir, 'mcp.json'))) ?? (await readJson(join(dir, '.mcp.json')));
  }
  return Object.entries(objectAt(file, 'mcpServers') ?? {}).flatMap(([name, spec]) =>
    isObject(spec) ? [[name, spec] as [string, Json]] : [],
  );
}

/** The app's declaration of one server, or null with the reason noted. A
 *  local server maps when it is Node running one JavaScript file in the
 *  folder, and starts here with the values its `env` names taken from
 *  this command's environment; a remote one maps when it speaks
 *  Streamable HTTP. */
function mapServer(name: string, spec: Json, notes: Notes): ServerSpec | null {
  const key = `mcpServers.${name}`;
  const url = textOf(spec.url);
  if (url !== undefined) {
    if (spec.type !== undefined && spec.type !== 'http' && spec.type !== 'streamable-http') {
      notes.add(`${key}.type`, 'Hearthscale reaches a remote MCP server over Streamable HTTP');
      return null;
    }
    if (spec.headers !== undefined) {
      notes.add(
        `${key}.headers`,
        'Hearthscale sends no fixed headers; a remote server that needs a sign-in uses OAuth',
      );
    }
    return {
      name,
      declaration: { url },
      open: () => new StreamableHTTPClientTransport(new URL(url)) as Transport,
    };
  }
  const command = textOf(spec.command);
  const args = textsOf(spec.args);
  const program = command
    ? basename(command)
        .toLowerCase()
        .replace(/\.exe$/, '')
    : '';
  const entry = args.length === 1 ? inside(posix.join(textOf(spec.cwd) ?? '.', args[0]!)) : null;
  if (program !== 'node' || !entry || !/\.(c?js|mjs)$/.test(entry)) {
    notes.add(
      key,
      'Hearthscale runs a local MCP server as one JavaScript file of the package on its own Node, with no other program and no arguments',
    );
    return null;
  }
  if (spec.cwd !== undefined) {
    notes.add(
      `${key}.cwd`,
      "the platform starts a bundled server in the app's data folder, so the server reads its own files relative to its entry",
    );
  }
  const env = Object.keys(objectAt(spec, 'env') ?? {});
  if (env.length > 0) {
    notes.add(
      `${key}.env`,
      `the values are not carried: the person enters ${env.join(', ')} as secrets of the app`,
    );
  }
  notes.add(
    key,
    `the server reaches only the hosts "environment.network" names, and OpenAI's package names none for it`,
  );
  return {
    name,
    declaration: { entry, ...(env.length > 0 && { env }) },
    open: (home, folder) =>
      new StdioClientTransport({
        command: process.execPath,
        args: [
          '--permission',
          `--allow-fs-read=${folder}`,
          `--allow-fs-read=${home}`,
          `--allow-fs-write=${home}`,
          join(folder, entry),
        ],
        cwd: home,
        env: {
          ...getDefaultEnvironment(),
          HOME: home,
          USERPROFILE: home,
          ...(process.env.ELECTRON_RUN_AS_NODE && { ELECTRON_RUN_AS_NODE: '1' }),
          ...Object.fromEntries(env.flatMap((n) => (process.env[n] ? [[n, process.env[n]]] : []))),
        },
        stderr: 'pipe',
      }),
  };
}

/** The `ui://` view a tool renders its results in. */
function viewOf(tool: Tool): string | undefined {
  const uri = objectAt(tool._meta, 'ui')?.resourceUri;
  return typeof uri === 'string' && uri.startsWith('ui://') ? uri : undefined;
}

/** A listing's `_meta` with a read's over it, the `ui` and `openai/ui`
 *  objects merged key by key. */
function mergedMeta(listed: Json | undefined, read: Json | undefined): Json {
  const merged: Json = { ...listed, ...read };
  for (const key of ['ui', 'openai/ui']) {
    const inner = { ...objectAt(listed, key), ...objectAt(read, key) };
    if (Object.keys(inner).length > 0) merged[key] = inner;
  }
  return merged;
}

/** Starts one server, reads what it lists and the `_meta` of its views,
 *  and stops it. */
async function readServer(spec: ServerSpec, folder: string): Promise<Served> {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'hearthscale-import-')));
  const transport = spec.open(home, folder);
  let said = '';
  if (transport instanceof StdioClientTransport) {
    transport.stderr?.on('data', (chunk: Buffer) => {
      said = (said + chunk.toString('utf8')).slice(-2000);
    });
  }
  const client = new Client({ name: 'hearthscale-import', version: '1' });
  try {
    await client.connect(transport, { timeout: CONNECT_TIMEOUT_MS });
    const tools: Tool[] = [];
    let cursor: string | undefined;
    do {
      const page = await client.listTools(cursor ? { cursor } : undefined);
      tools.push(...page.tools);
      cursor = page.nextCursor;
    } while (cursor);
    const listed = new Map<string, Json>();
    const uris = new Set(tools.flatMap((tool) => viewOf(tool) ?? []));
    if (client.getServerCapabilities()?.resources) {
      do {
        const page = await client.listResources(cursor ? { cursor } : undefined);
        for (const resource of page.resources) {
          if (resource._meta) listed.set(resource.uri, resource._meta);
          if (resource.mimeType === VIEW_MIME && resource.uri.startsWith('ui://')) {
            uris.add(resource.uri);
          }
        }
        cursor = page.nextCursor;
      } while (cursor);
    }
    const views: Served['views'] = new Map();
    for (const uri of uris) {
      const read = await client.readResource({ uri });
      const content = read.contents.find((c) => c.uri === uri) ?? read.contents[0];
      views.set(uri, {
        meta: mergedMeta(listed.get(uri), content?._meta),
        document: content && 'text' in content ? content.text : '',
      });
    }
    return {
      spec,
      capabilities: (client.getServerCapabilities() ?? {}) as Json,
      tools,
      views,
    };
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    throw new Error(
      `the MCP server "${spec.name}" did not answer its listing: ${reason}${said.trim() ? `\n${said.trim()}` : ''}`,
    );
  } finally {
    await client.close().catch(() => {});
    await rm(home, { recursive: true, force: true });
  }
}

/** A surface id from a tool's name: `cad.listParts` is `cad-list-parts`. */
function surfaceId(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** The notes on the `openai/*` keys of each server's capabilities and
 *  each tool's `_meta`, and the `@` search: the first tool that
 *  `openai/extensions` marks with `mentions/search`. */
function toolNotes(served: Served[], notes: Notes): string | undefined {
  let mentions: string | undefined;
  for (const { spec, capabilities, tools } of served) {
    for (const block of ['extensions', 'experimental']) {
      for (const key of Object.keys(objectAt(capabilities, block) ?? {})) {
        if (key === 'openai/settings') {
          notes.add(
            'capabilities["openai/settings"]',
            "the server keeps its own settings, and Hearthscale's settings page shows the settings an app.json declares; the OpenAI app's settings stay in its own views",
            spec.name,
          );
        } else if (key.startsWith('openai/')) {
          notes.add(`capabilities["${key}"]`, NO_COUNTERPART, spec.name);
        }
      }
    }
    for (const tool of tools) {
      const meta = tool._meta ?? {};
      for (const key of Object.keys(meta)) {
        if (key === 'openai/iconStyle') {
          notes.add(
            '_meta["openai/iconStyle"]',
            "the rail shows the app's icon as it is",
            tool.name,
          );
        } else if (
          key.startsWith('openai/') &&
          key !== 'openai/ui' &&
          key !== 'openai/extensions'
        ) {
          notes.add(`_meta["${key}"]`, NO_COUNTERPART, tool.name);
        }
      }
      for (const key of Object.keys(objectAt(meta, 'openai/ui') ?? {})) {
        if (key === 'preferredModelDisplayMode') {
          notes.add('_meta["openai/ui"].preferredModelDisplayMode', INLINE_FIRST, tool.name);
        } else if (key !== 'entrypoints') {
          notes.add(`_meta["openai/ui"].${key}`, NO_COUNTERPART, tool.name);
        }
      }
      for (const key of Object.keys(objectAt(meta, 'openai/extensions') ?? {})) {
        if (key !== 'mentions/search') {
          notes.add(`_meta["openai/extensions"]["${key}"]`, NO_COUNTERPART, tool.name);
        } else if (mentions === undefined) {
          mentions = tool.name;
        } else {
          notes.add(
            '_meta["openai/extensions"]["mentions/search"]',
            `an app has one @ search, ${mentions}`,
            tool.name,
          );
        }
      }
    }
  }
  return mentions;
}

/** One view surface per tool with `openai/ui` entrypoints: `global` takes
 *  the rail, the first one only, with its quick action; `thread` and
 *  `settings` list the surface in the launcher; `file` lists it there too
 *  and opens the extensions it names. */
function surfacesOf(served: Served[], notes: Notes): SurfaceDeclaration[] {
  const surfaces: SurfaceDeclaration[] = [];
  const ids = new Set<string>();
  const opened = new Set<string>();
  let rail = false;
  for (const tool of served.flatMap((s) => s.tools)) {
    const entrypoints = objectAt(tool._meta, 'openai/ui')?.entrypoints;
    if (!Array.isArray(entrypoints) || entrypoints.length === 0) continue;
    const view = viewOf(tool);
    if (view === undefined) {
      notes.add('entrypoints', 'the tool names no ui:// view in "_meta.ui.resourceUri"', tool.name);
      continue;
    }
    const placements = new Set<Placement>();
    const opens: string[] = [];
    const quickActions: { title: string; tool: string; args?: Record<string, unknown> }[] = [];
    for (const entry of entrypoints.filter(isObject)) {
      const type = String(entry.type);
      if (type === 'global') {
        const quick = objectAt(entry, 'quickAction');
        if (!rail) {
          rail = true;
          placements.add('rail');
        } else {
          placements.add('tab');
          notes.add(
            'global entrypoint',
            'one surface of an app takes the rail; this one opens from the launcher',
            tool.name,
          );
        }
        const target = objectAt(quick, 'target');
        const title = textOf(quick?.title);
        const name = textOf(target?.name);
        if (quick && placements.has('rail') && target?.type === 'tool' && title && name) {
          const args = objectAt(target, 'arguments');
          quickActions.push({
            title,
            tool: name,
            ...(args && Object.keys(args).length > 0 && { args }),
          });
          if (quick.icons !== undefined) {
            notes.add(
              'quickAction.icons',
              "a quick action is a row of the rail button's menu, which shows no icon",
              tool.name,
            );
          }
        } else if (quick) {
          notes.add('quickAction', 'a quick action calls a tool from the rail button', tool.name);
        }
      } else if (type === 'thread') {
        placements.add('tab');
      } else if (type === 'file') {
        placements.add('tab');
        for (const extension of textsOf(entry.extensions).map((e) => e.toLowerCase())) {
          if (opened.has(extension)) {
            notes.add('file entrypoint', `another surface opens ${extension}`, tool.name);
          } else {
            opened.add(extension);
            opens.push(extension);
          }
        }
      } else if (type === 'settings') {
        placements.add('tab');
        notes.add(
          'settings entrypoint',
          "the settings page opens an app's view only from a button among the settings its app.json declares; the view opens from the launcher",
          tool.name,
        );
        if (entry.searchTerms !== undefined) {
          notes.add('settings entrypoint searchTerms', NO_COUNTERPART, tool.name);
        }
      } else {
        notes.add(`entrypoint "${type}"`, NO_COUNTERPART, tool.name);
      }
    }
    if (placements.size === 0) continue;
    if (tool.icons !== undefined) {
      notes.add(
        'icons',
        "a surface's icon is a file of the package; the surface shows the app's icon",
        tool.name,
      );
    }
    let id = surfaceId(tool.name);
    for (let n = 2; ids.has(id); n++) id = `${surfaceId(tool.name)}-${n}`;
    ids.add(id);
    surfaces.push({
      id,
      kind: 'view',
      title: tool.title ?? tool.annotations?.title ?? tool.name,
      entry: view,
      tool: tool.name,
      placements: PLACEMENTS.filter((p) => placements.has(p)),
      ...(quickActions.length > 0 && { quickActions }),
      ...(opens.length > 0 && { opens }),
    });
  }
  return surfaces;
}

/** The host an origin of a view's CSP names, as `environment.network`
 *  writes it, without the port its scheme implies; null for an origin
 *  that is not a web or socket address. */
function hostOf(origin: string): string | null {
  const m = /^(?:(https?|wss?):\/\/)?(\*\.)?([a-z0-9.-]+)(?::(\d+))?\/?$/i.exec(origin.trim());
  if (!m) return null;
  const [, scheme = 'https', wild = '', host, port] = m;
  const implied = /^(https|wss)$/i.test(scheme) ? '443' : '80';
  return `${wild}${host!.toLowerCase()}${port && port !== implied ? `:${port}` : ''}`;
}

/** What the views ask of the host: the hosts of their CSP, the device
 *  permissions of their `_meta.ui`, and `files.open` for a view whose
 *  document names `openai/files/open`, which the host offers a view only
 *  when its app names `files.open` in `uses`. */
function viewNeeds(
  served: Served[],
  notes: Notes,
): { network: string[]; permissions: ViewPermission[]; opensFiles: boolean } {
  const network = new Set<string>();
  const permissions = new Set<ViewPermission>();
  let opensFiles = false;
  for (const [uri, { meta, document }] of served.flatMap((s) => [...s.views])) {
    if (document.includes('openai/files/open')) opensFiles = true;
    const ui = objectAt(meta, 'ui') ?? {};
    for (const [field, origins] of Object.entries(objectAt(ui, 'csp') ?? {})) {
      if (!CSP_FIELDS.has(field)) {
        notes.add(`_meta.ui.csp.${field}`, NO_COUNTERPART, uri);
        continue;
      }
      for (const origin of textsOf(origins)) {
        const host = hostOf(origin);
        if (host) network.add(host);
        else notes.add(`_meta.ui.csp.${field}`, `${origin} is not a web address`, uri);
      }
    }
    for (const name of Object.keys(objectAt(ui, 'permissions') ?? {})) {
      const permission = PERMISSIONS[name];
      if (permission) permissions.add(permission);
      else notes.add(`_meta.ui.permissions.${name}`, NO_COUNTERPART, uri);
    }
    if (ui.domain !== undefined) {
      notes.add('_meta.ui.domain', "a view runs on its app's own origin", uri);
    }
    for (const [key, value] of Object.entries(objectAt(meta, 'openai/ui') ?? {})) {
      if (key === 'preferredDisplayMode') {
        if (value !== 'inline') {
          notes.add('_meta["openai/ui"].preferredDisplayMode', INLINE_FIRST, uri);
        }
      } else if (key !== 'availableDisplayModes') {
        notes.add(`_meta["openai/ui"].${key}`, NO_COUNTERPART, uri);
      }
    }
    for (const key of Object.keys(meta)) {
      if (key.startsWith('openai/') && key !== 'openai/ui') {
        notes.add(`_meta["${key}"]`, NO_COUNTERPART, uri);
      }
    }
  }
  return { network: [...network].sort(), permissions: [...permissions].sort(), opensFiles };
}

/** The app's icon: `logo`, with `logoDark` for the dark scheme. */
function iconOf(iface: Json, notes: Notes): Schemed | undefined {
  const logo = pathAt(iface.logo);
  const dark = pathAt(iface.logoDark);
  for (const [key, path] of [
    ['logo', logo],
    ['logoDark', dark],
  ] as const) {
    if (path && !shown(path)) {
      notes.add(
        `interface.${key}`,
        `${path} is not icon.svg, icon.png or a file under assets/, the pictures an app shows`,
      );
    }
  }
  if (!logo || !shown(logo)) return undefined;
  return dark && shown(dark) && dark !== logo ? { light: logo, dark } : logo;
}

/** The category whose key, or a part of whose words, an OpenAI category
 *  names: "Developer Tools" is `coding`, "Coding and developer tools". */
function categoryOf(name: string): Category | null {
  const wanted = name.trim().toLowerCase();
  for (const [key, words] of Object.entries(CATEGORIES)) {
    if (key === wanted || words.toLowerCase().split(' and ').includes(wanted)) {
      return key as Category;
    }
  }
  return null;
}

/** The skill folders: the manifest's `skills`, else `skills/`, which a
 *  portable plugin holds its skills in. */
function skillsOf(dir: string, manifest: Json): string[] {
  const named = manifest.skills;
  const paths =
    typeof named === 'string'
      ? [named]
      : Array.isArray(named)
        ? textsOf(named)
        : existsSync(join(dir, 'skills'))
          ? ['skills']
          : [];
  return paths.flatMap((path) => inside(path) || []);
}

/** Every file under a folder by its path inside it, hidden folders and
 *  `node_modules` passed over; a file is read only when asked for. */
async function packageFilesIn(dir: string): Promise<PackageFiles> {
  const names: string[] = [];
  const walk = async (at: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(at, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(join(at, entry.name), rel);
      else names.push(rel);
    }
  };
  await walk(dir, '');
  return { names, read: async (name) => new Uint8Array(await readFile(join(dir, name))) };
}

export async function importPlugin(dir: string): Promise<void> {
  const target = join(dir, 'app.json');
  if (existsSync(target)) throw new Error(`${target} exists; remove it to import the folder again`);
  const plugin = await readPlugin(dir);
  const { manifest } = plugin;
  const iface = objectAt(plugin.openai, 'interface') ?? objectAt(manifest, 'interface') ?? {};
  const notes = new Notes();
  manifestNotes(plugin, iface, notes);

  const specs = (await serverEntries(dir, manifest)).flatMap(
    ([name, spec]) => mapServer(name, spec, notes) ?? [],
  );
  const folder = await realpath(dir);
  const served: Served[] = [];
  for (const spec of specs) served.push(await readServer(spec, folder));
  const mentions = toolNotes(served, notes);
  const surfaces = surfacesOf(served, notes);
  const { network, permissions, opensFiles } = viewNeeds(served, notes);

  const category = textOf(iface.category);
  const categories = category ? categoryOf(category) : null;
  if (category && !categories) {
    notes.add(
      'interface.category',
      `"${category}" is none of the categories ${Object.keys(CATEGORIES).join(', ')}`,
    );
  }
  const icon = iconOf(iface, notes);
  const skills = skillsOf(dir, manifest);
  const author =
    textOf(iface.developerName) ??
    textOf(objectAt(manifest, 'author')?.name) ??
    textOf(manifest.author);
  const license = textOf(manifest.license);
  const examples =
    typeof iface.defaultPrompt === 'string' ? [iface.defaultPrompt] : textsOf(iface.defaultPrompt);
  const mcp = served.map((s) => s.spec.declaration);
  const bundled = mcp.some((server) => 'entry' in server);
  const app: Json = {
    id: manifest.name,
    name: textOf(iface.displayName) ?? manifest.name,
    version: manifest.version,
    api: MANIFEST_API,
    description: textOf(iface.shortDescription) ?? manifest.description,
    ...(author && { author }),
    ...(license && { license }),
    ...(categories && { categories: [categories] }),
    ...(icon && { icon }),
    ...((bundled || network.length > 0) && {
      environment: { kind: 'process', ...(network.length > 0 && { network }) },
    }),
    ...(mcp.length > 0 && { mcp }),
    ...(surfaces.length > 0 && { surfaces }),
    ...(mentions && { mentions: { tool: mentions } }),
    ...(opensFiles && { uses: ['files.open'] }),
    ...(permissions.length > 0 && { permissions }),
    ...(skills.length > 0 && { capabilities: { skills } }),
    ...(examples.length > 0 && { examples }),
  };
  await writeFile(target, `${JSON.stringify(app, null, 2)}\n`);
  const tools = served.reduce((n, s) => n + s.tools.length, 0);
  console.log(`wrote ${target} from ${plugin.file}`);
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  console.log(
    `  ${count(surfaces.length, 'surface')}, ${count(mcp.length, 'MCP server')}, ${count(tools, 'tool')}`,
  );

  let problems: string[];
  try {
    problems = packageProblems(parseManifest(app), await packageFilesIn(dir));
  } catch (e) {
    problems = (e instanceof Error ? e.message : String(e)).replace(/^app\.json: /, '').split('; ');
  }
  if (problems.length > 0) {
    process.exitCode = 1;
    console.log('app.json needs these fixed before it links:');
    for (const problem of problems) console.log(`  ${problem}`);
  }
  const lines = notes.lines();
  if (lines.length > 0) {
    console.log('not carried:');
    for (const line of lines) console.log(`  ${line}`);
  }
  const listing = ['icon', 'categories', 'license', 'payment'].filter((key) => !(key in app));
  if (listing.length > 0) {
    console.log(`a Marketplace listing also needs ${listing.map((k) => `"${k}"`).join(', ')}`);
  }
}
