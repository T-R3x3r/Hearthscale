import {
  declaredFacts,
  type AgentRoot,
  type CoreToolName,
  type EnvironmentKind,
  type Manifest,
  type MarketEntry,
  type MarketPackageEntry,
  type Uses,
  type ViewPermission,
} from '@hearthscale/contract';

/**
 * Reading a package: its consent facts in words, the ids an entry
 * recommends, and a README's relative links made absolute against the
 * address it was read from.
 */

const ENVIRONMENT_WORDS: Record<EnvironmentKind, string> = {
  process: 'Runs in its own environment',
  vm: 'Runs in its own virtual machine',
};

const USES_WORDS: Record<Uses, string> = {
  sessions: 'Reads and continues its own conversations',
  'sessions.create': 'May start conversations in your other apps',
  secrets: 'Keeps its own secrets in the system keychain',
  notifications: 'Sends notifications',
  readers: 'Reads file formats for other apps',
  roots: 'Asks for folders to work in',
  exec: 'Runs programs in its sandbox',
  catalogue: 'Finds and uses other apps',
  oauth: 'Signs in to online services of its own, with your approval',
  surface: 'Can browse as you',
  store: 'Keeps its own data on this computer',
  events: 'Updates its screens and conversations from its own work',
  models: 'Runs your models for its own work',
  jobs: 'Makes pictures and media with your models',
  terminals: 'Opens terminals in folders you gave it',
  'files.open': 'Opens files in your other apps',
  'surfaces.open': 'Opens apps beside itself',
  peers: 'Connects to itself on your other devices',
};

const PERMISSION_WORDS: Record<ViewPermission, string> = {
  camera: 'Uses your camera',
  microphone: 'Uses your microphone',
  geolocation: 'Reads where you are',
  'clipboard-write': 'Writes to your clipboard',
};

const ROOT_WORDS: Record<AgentRoot, string> = {
  home: 'Reads your home folder',
  workspace: 'Reads and writes its own workspace folder',
  memory: 'Keeps notes between conversations',
};

const CORE_TOOL_WORDS: Record<CoreToolName, string> = {
  read: 'Reads files',
  write: 'Writes files',
  edit: 'Edits files',
  find: 'Finds files by name',
  grep: 'Searches inside files',
  bash: 'Runs commands in its sandbox',
  exec: 'Runs programs that call its tools',
  exec_wait: 'Collects programs that run on',
  bash_wait: 'Reads and answers its commands in the background',
  generate: 'Generates pictures and media',
  spawn_agent: 'Starts helper conversations',
  message_agent: 'Messages its helpers',
  wait_agents: 'Waits for its helpers',
  stop_agent: 'Stops its helpers',
  ask: 'Asks you questions',
  tool_search: 'Finds tools of other apps and connectors',
  tool_call: 'Calls tools of other apps and connectors',
  workspace_open: 'Opens apps beside the conversation',
};

/** The titles of what the facts name by id. */
interface Titles {
  tools: Record<string, string>;
  views: Record<string, string>;
  asks: Record<string, string>;
}

/**
 * What a package may do, in the words a person reads: one line per fact,
 * and one per group of tools, views, formats and asks. The settings page,
 * the enable card and the Marketplace say the same lines. A manifest adds
 * what the package draws itself, its own window and its panels, and the
 * titles of its tools, views and asks; a listing names the tools and
 * views it summarises. `nameOf` names a package the manifest recommends,
 * by its id, as the caller knows it.
 */
export function factLines(
  of: Manifest | MarketPackageEntry,
  nameOf: (id: string) => string,
): string[] {
  const lines = 'facts' in of ? [] : drawnLines(of);
  const facts = 'facts' in of ? of.facts : declaredFacts(of);
  const titles: Titles =
    'facts' in of
      ? {
          tools: Object.fromEntries((of.capabilities?.tools ?? []).map((t) => [t.name, t.title])),
          views: Object.fromEntries((of.capabilities?.views ?? []).map((v) => [v.id, v.title])),
          asks: {},
        }
      : {
          tools: Object.fromEntries((of.tools ?? []).map((t) => [t.name, t.title])),
          views: Object.fromEntries((of.capabilities?.views ?? []).map((v) => [v.id, v.title])),
          asks: Object.fromEntries((of.contributes?.asks ?? []).map((a) => [a.kind, a.title])),
        };
  const values = (kind: string, among = facts) =>
    among.filter((f) => f.startsWith(`${kind}:`)).map((f) => f.slice(kind.length + 1));

  lines.push(...inOrder(ENVIRONMENT_WORDS, values('environment')));
  for (const host of values('network')) {
    lines.push(host === '*' ? 'Talks to any host on the network' : `Talks to the network: ${host}`);
  }
  for (const url of values('mcp')) lines.push(`Talks to the MCP server at ${url}`);
  if (values('lifetime').includes('service')) lines.push('Keeps running in the background');
  lines.push(...inOrder(PERMISSION_WORDS, values('permission')));

  // The default agent's facts stand bare, a named agent's under
  // `agent:<name>:`.
  const named = values('agent');
  const agents = [
    { name: null as string | null, facts },
    ...[...new Set(named.map((f) => f.slice(0, f.indexOf(':'))))].map((name) => ({
      name,
      facts: values(name, named),
    })),
  ];
  for (const agent of agents) {
    for (const fact of values('model', agent.facts)) {
      const [kind = '', flags = ''] = fact.split(':');
      const need = flags.split(',');
      const model = `${article(kind)} ${kind} model${need.includes('tools') ? ' that takes tools' : ''}${need.includes('vision') ? ', and sends it the images you attach' : ''}`;
      lines.push(
        agent.name === null ? `Runs on ${model}` : `Its agent "${agent.name}" runs on ${model}`,
      );
    }
  }
  // A core tool is `tool:core:<name>`; any other `tool:` fact is the
  // package's own tool.
  const coreName = (fact: string) => (fact.startsWith('core:') ? fact.slice('core:'.length) : '');
  const ofAgents = (kind: string) => agents.flatMap((agent) => values(kind, agent.facts));
  lines.push(...inOrder(ROOT_WORDS, ofAgents('root')));
  lines.push(...inOrder(CORE_TOOL_WORDS, ofAgents('tool').map(coreName)));

  for (const model of values('models')) {
    const [kind = '', required] = model.split(':');
    lines.push(`${required ? 'Needs' : 'Uses'} ${article(kind)} ${kind} model`);
  }
  lines.push(...inOrder(USES_WORDS, values('uses')));
  for (const name of values('mentions')) {
    lines.push(`Runs its tool ${quoted([titles.tools[name] ?? name])} when you type @`);
  }

  const tools = values('tool')
    .filter((f) => !Object.hasOwn(CORE_TOOL_WORDS, coreName(f)))
    .map((f) => {
      const [name = '', flags = ''] = f.split(':');
      return { title: titles.tools[name] ?? name, flags: flags.split(',') };
    });
  for (const [mutating, outbound] of [
    [true, true],
    [true, false],
    [false, true],
  ] as const) {
    const group = tools
      .filter((t) => t.flags.includes('mutating') === mutating)
      .filter((t) => t.flags.includes('outbound') === outbound)
      .map((t) => t.title);
    if (group.length === 0) continue;
    const one = group.length === 1;
    const acts = [
      mutating ? (one ? 'changes things' : 'change things') : null,
      outbound ? (one ? 'sends data out' : 'send data out') : null,
    ].filter((act) => act !== null);
    lines.push(`Its ${noun('tool', group)} ${quoted(group)} ${acts.join(' and ')}`);
  }

  const offered = values('capability');
  const offeredTools = values('tool', offered).map((name) => titles.tools[name] ?? name);
  if (offeredTools.length > 3) {
    lines.push(`Offers ${offeredTools.length} of its tools to other apps`);
  } else if (offeredTools.length > 0) {
    lines.push(`Offers its ${noun('tool', offeredTools)} ${quoted(offeredTools)} to other apps`);
  }
  const views = values('view', offered).map((id) => titles.views[id] ?? id);
  if (views.length > 0) {
    lines.push(`Shows its ${noun('view', views)} ${quoted(views)} inside other apps`);
  }
  if (offered.some((f) => f === 'skills' || f.startsWith('skills:'))) {
    lines.push('Offers skills to other apps');
  }

  for (const id of values('recommends')) {
    lines.push(`Works with ${nameOf(id)}, offered when you install`);
  }
  const formats = values('format');
  if (formats.length > 0) lines.push(`Reads ${listed(formats)} files`);
  const asks = values('ask').map((kind) => titles.asks[kind] ?? kind);
  if (asks.length > 0) lines.push(`Asks you in its own ${noun('card', asks)}: ${quoted(asks)}`);
  return [...new Set(lines)];
}

/** The words a table holds for the keys given, in the table's order. */
function inOrder<K extends string>(table: Record<K, string>, held: string[]): string[] {
  return (Object.keys(table) as K[]).filter((key) => held.includes(key)).map((key) => table[key]);
}

/** What a manifest draws itself, which no consent fact states: its own
 *  window and its panels. */
function drawnLines(manifest: Manifest): string[] {
  const lines: string[] = [];
  if (manifest.contributes?.main?.kind === 'own') {
    lines.push('Runs code in the app window', "Can draw windows that look like Hearthscale's");
  }
  const panels = (manifest.contributes?.panels ?? []).map((p) => p.title);
  if (panels.length > 0) lines.push(`Runs code in its ${noun('panel', panels)} ${quoted(panels)}`);
  return lines;
}

/** "a" or "an" before a kind of model. */
function article(kind: string): string {
  return /^[aeiou]/.test(kind) ? 'an' : 'a';
}

/** A noun in the number a list asks for. */
function noun(word: string, list: string[]): string {
  return list.length === 1 ? word : `${word}s`;
}

/** Items as a sentence reads them: "a", "a and b", "a, b and c". */
function listed(items: string[]): string {
  return items.length === 1
    ? items[0]!
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Titles in quotation marks, as a sentence reads them. */
function quoted(items: string[]): string {
  return listed(items.map((item) => `"${item}"`));
}

/** A README's relative image and link addresses, made absolute against
 *  the folder the README was read from, so a picture beside it draws. */
export function absoluteReadme(markdown: string, readmeUrl: string): string {
  const base = readmeUrl.slice(0, readmeUrl.lastIndexOf('/') + 1);
  return markdown.replace(
    /(!?\[[^\]]*\]\()(?!(?:[a-z]+:|#|\/))([^)\s]+)/g,
    (_match, open: string, path: string) => `${open}${base}${path}`,
  );
}

/** The entry's date fields, absent on a connector. */
export function datesOf(entry: MarketEntry): { published: string; updated: string } | null {
  return 'publishedAt' in entry ? { published: entry.publishedAt, updated: entry.updatedAt } : null;
}
