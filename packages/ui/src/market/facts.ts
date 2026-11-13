import {
  PLATFORM_NAMES,
  declaredFacts,
  type AgentRoot,
  type CoreToolName,
  type EnvironmentKind,
  type Manifest,
  type MarketPackageEntry,
  type ProgramEvent,
  type SystemEvent,
  type Uses,
  type ViewPermission,
} from '@hearthscale/contract';

/**
 * Reading a package: its consent facts in words, the ids an entry
 * recommends, and a README's relative links made absolute against the
 * address it was read from.
 */

const ENVIRONMENT_WORDS: Record<EnvironmentKind, string> = {
  process: 'Runs a separate program on this device',
  vm: 'Runs a separate program in a virtual machine',
};

const USES_WORDS: Record<Uses, string> = {
  sessions: 'Reads and continues conversations started in this app',
  'sessions.create': 'Starts conversations in your other apps',
  secrets: 'Keeps secrets in your device’s secure storage',
  notifications: 'Sends you notifications',
  readers: 'Helps your other apps read more types of files',
  roots: 'Asks you for files and folders to work with',
  'net.ask': 'Asks to connect to servers you name, like one at home',
  exec: 'Runs programs in a sandbox',
  catalogue: 'Finds and uses tools from your other apps',
  surface: 'Browses the web as you',
  store: 'Saves data on this device',
  db: 'Saves data on this device',
  events: 'Sends updates to the pages and conversations of this app',
  models: 'Uses your models, and may ask you to install more',
  jobs: 'Makes pictures, sound and more with your models',
  terminals: 'Opens terminals in folders you shared with this app',
  'files.open': 'Opens files in your other apps',
  'surfaces.open': 'Opens your other apps alongside this one, and hands them files',
  peers: 'Connects to the same app on other devices, in rooms you create or join',
  index: 'Makes documents searchable on this device, with your models',
  'capture.microphone': 'Uses your microphone',
  'capture.system-sound': 'Listens to the sound your device plays',
  'capture.program-sound': 'Listens to the sound your other programs play',
  'capture.screen': 'Sees your screen',
  'capture.window': 'Sees the windows of your other programs',
  'capture.camera': 'Uses your camera',
  'desktop.context': 'Reads which program you are using, the text you select and your clipboard',
  'desktop.around': 'Reads the text around the cursor in your programs',
  'desktop.actions': 'Types into your programs',
  'desktop.overlay': 'Shows notes and panels over your other programs',
  'input.controller':
    'Reads your game controllers, even while you use other programs, and makes them rumble',
  'system.state':
    'Reads when you are away, and your device’s lock, power, network, displays, light or dark mode and media keys',
};

const PERMISSION_WORDS: Record<Extract<ViewPermission, string>, string> = {
  camera: 'Uses your camera',
  microphone: 'Uses your microphone',
  geolocation: 'Uses your location',
  'clipboard-write': 'Copies things to your clipboard',
};

/** The devices of each family a view opens, as a line names them. */
const DEVICE_WORDS: Record<string, string> = {
  'device.hid': 'Uses the HID devices you choose',
  'device.usb': 'Uses the USB devices you choose',
  'device.serial': 'Uses the serial ports you choose',
  'device.bluetooth': 'Connects to the Bluetooth devices you choose',
};

/** A filter's field and its value as a line names them. */
const FILTER_WORDS: Record<string, (value: string) => string> = {
  vendorId: (v) => `vendor ${v}`,
  productId: (v) => `product ${v}`,
  usagePage: (v) => `usage page ${v}`,
  usage: (v) => `usage ${v}`,
  classCode: (v) => `class ${v}`,
  usbVendorId: (v) => `vendor ${v}`,
  usbProductId: (v) => `product ${v}`,
  services: (v) => `the ${noun('service', v.split('/'))} ${listed(v.split('/'))}`,
  namePrefix: (v) => `a name that starts with “${decodeURIComponent(v)}”`,
};

/** The devices a filter of a consent fact names, in words. */
function filterLine(filter: string): string {
  return filter
    .split('+')
    .map((field) => {
      const at = field.indexOf('=');
      const name = field.slice(0, at);
      return FILTER_WORDS[name]?.(field.slice(at + 1)) ?? field;
    })
    .join(' with ');
}

/** The words of a device permission's fact, after `permission:`; none
 *  for a permission that is a word. */
function deviceLine(fact: string): string | null {
  const cut = fact.indexOf(':');
  const word = cut === -1 ? fact : fact.slice(0, cut);
  const rest = cut === -1 ? '' : fact.slice(cut + 1);
  if (word === 'device.midi') {
    return rest === 'sysex'
      ? 'Uses your MIDI devices, and can change their settings and firmware'
      : 'Uses your MIDI devices';
  }
  const family = DEVICE_WORDS[word];
  if (!family) return null;
  return `${family} that have ${either(rest.split(',').map(filterLine))}`;
}

const ROOT_WORDS: Record<AgentRoot, string> = {
  home: 'Reads your home folder',
  workspace: 'Reads and writes files in a workspace folder',
  memory: 'Remembers things between conversations',
};

const CORE_TOOL_WORDS: Record<CoreToolName, string> = {
  read: 'Reads files',
  write: 'Writes files',
  edit: 'Edits files',
  find: 'Finds files by name',
  grep: 'Searches inside files',
  file_search: 'Searches the folders you add to the file index',
  bash: 'Runs commands in a sandbox',
  exec: 'Runs code that calls tools',
  exec_wait: 'Waits for or stops programs started in the sandbox',
  bash_wait: 'Reads and answers commands that run in the background',
  python: 'Runs Python code in a sandbox',
  generate: 'Makes pictures, sound and more with your models',
  spawn_agent: 'Starts helper conversations',
  message_agent: 'Messages helper conversations',
  wait_agents: 'Waits for helper conversations',
  stop_agent: 'Stops helper conversations',
  ask: 'Asks you questions',
  tool_search: 'Finds tools from your other apps and connectors',
  tool_call: 'Uses tools from your other apps and connectors',
  workspace_open: 'Opens apps beside the conversation',
};

const PROGRAM_EVENT_WORDS: Record<ProgramEvent, string> = {
  start: 'starts',
  end: 'ends',
  front: 'comes to the front',
};

const SYSTEM_EVENT_WORDS: Record<SystemEvent, string> = {
  idle: 'you leave the device idle',
  active: 'you come back to the device',
  lock: 'you lock the device',
  unlock: 'you unlock the device',
  sleep: 'the device goes to sleep',
  wake: 'the device wakes',
  power: 'the device moves between mains and battery power',
  network: 'the device goes online or offline',
};

/** The titles of what the facts name by id; a listing names no kind of
 *  account a package adds. */
interface Titles {
  tools: Record<string, string>;
  asks: Record<string, string>;
  providers?: Record<string, string>;
}

/** The keys of a hotkey as a person reads them, in the words of the shell's
 *  shortcuts: each of two words apart. @category Settings */
export function hotkeyWords(keys: string, mac = false): string {
  return keys
    .split('+')
    .map((word) => {
      const own = word.replace(/^(CommandOrControl|CmdOrCtrl)$/, mac ? 'Command' : 'Control');
      const apart = own
        .replace(/^([A-Z][a-z]+)([A-Z][a-z]+)$/, '$1 $2')
        .replace(/^Mouse/, 'Mouse ');
      return mac ? apart : apart.replace(/Control$/, 'Ctrl').replace(/Super$/, 'Win');
    })
    .join('+');
}

/**
 * What a package may do, in the words a person reads: one line per fact,
 * and one per group of tools, formats and asks. The settings page, the
 * enable card and the Marketplace say the same lines. A manifest adds
 * what the package draws itself and the pages of its surfaces; both name
 * tools and asks by their titles.
 * `nameOf` names a package the manifest recommends, by its id, as the
 * caller knows it. `keysOf` writes the keys of a hotkey in the words of
 * the reader's system, where the caller knows it, and in `hotkeyWords`'
 * own words where it does not.
 */
export function factLines(
  of: Manifest | MarketPackageEntry,
  nameOf: (id: string) => string,
  keysOf: (keys: string) => string,
): string[] {
  if ('facts' in of) return wordsOf(of.facts, of.titles, nameOf, keysOf);
  return [
    ...new Set([...drawnLines(of), ...wordsOf(declaredFacts(of), titlesOf(of), nameOf, keysOf)]),
  ];
}

/** Facts an app's update added, which wait for the person's review, in
 *  the words its page says the rest in, its tools and asks named by the
 *  titles its manifest gives them. */
export function reviewLines(
  facts: string[],
  manifest: Manifest,
  nameOf: (id: string) => string,
  keysOf: (keys: string) => string,
): string[] {
  return wordsOf(facts, titlesOf(manifest), nameOf, keysOf);
}

/** The titles a manifest gives its tools and asks. */
function titlesOf(manifest: Manifest): Titles {
  return {
    tools: Object.fromEntries((manifest.tools ?? []).map((t) => [t.name, t.title])),
    asks: Object.fromEntries((manifest.asks ?? []).map((a) => [a.kind, a.title])),
    providers: Object.fromEntries((manifest.providers ?? []).map((p) => [p.id, p.name])),
  };
}

/** Consent facts in words: one line per fact, and one per group of tools,
 *  formats and asks. */
function wordsOf(
  facts: string[],
  titles: Titles,
  nameOf: (id: string) => string,
  keysOf: (keys: string) => string,
): string[] {
  const lines: string[] = [];
  const values = (kind: string, among = facts) =>
    among.filter((f) => f.startsWith(`${kind}:`)).map((f) => f.slice(kind.length + 1));

  lines.push(...inOrder(ENVIRONMENT_WORDS, values('environment')));
  for (const host of values('network')) {
    lines.push(
      host === '*'
        ? 'Connects to any server, on the internet or your network'
        : `Connects to ${host}`,
    );
  }
  for (const port of values('listen')) {
    lines.push(`Accepts connections from other programs on this device, on port ${port}`);
  }
  for (const url of values('mcp')) lines.push(`Sends requests to the tools at ${url}`);
  for (const url of values('mcp-sign-in')) lines.push(`Signs you in at ${url}`);
  if (values('lifetime').includes('service')) lines.push('Keeps running in the background');
  lines.push(...inOrder(PERMISSION_WORDS, values('permission')));
  for (const fact of values('permission')) {
    const line = deviceLine(fact);
    if (line) lines.push(line);
  }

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
      const can = [
        need.includes('tools') ? 'use tools' : null,
        need.includes('vision') ? 'see the pictures you attach' : null,
      ].filter((c) => c !== null);
      const model = `${article(kind)} ${kind} model${can.length ? ` that can ${listed(can)}` : ''}`;
      lines.push(
        agent.name === null
          ? `Its agent uses ${model}`
          : `Its agent ${quoted([agent.name])} uses ${model}`,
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
    const [kind = '', flags = ''] = model.split(':');
    const need = flags.split(',').filter(Boolean);
    const tasks = need.filter((flag) => flag !== 'required');
    lines.push(
      `${need.includes('required') ? 'Needs' : 'Uses'} ${article(kind)} ${kind} model${tasks.length ? ` for ${listed(tasks)}` : ''}`,
    );
  }
  lines.push(...inOrder(USES_WORDS, values('uses')));
  const providerName = (id: string) =>
    titles.providers?.[id] ?? (PLATFORM_NAMES.accountProviders as Record<string, string>)[id] ?? id;
  for (const id of values('account')) {
    lines.push(`Uses the ${providerName(id)} accounts you connect to this app`);
  }
  for (const id of values('provider')) lines.push(`Lets you add ${providerName(id)} accounts`);
  /** A fact of a kind of account the package adds: its id, and what it names. */
  const ofProvider = (kind: string) =>
    values(kind).map((fact) => {
      const cut = fact.indexOf(':');
      return { name: providerName(fact.slice(0, cut)), what: fact.slice(cut + 1) };
    });
  for (const { name, what } of ofProvider('provider-host')) {
    lines.push(`Connects to ${what} for ${name} accounts`);
  }
  for (const { name, what } of ofProvider('provider-sign-in')) {
    lines.push(`Signs in to ${name} through ${what}`);
  }
  for (const name of values('mentions')) {
    lines.push(`Runs ${quoted([titles.tools[name] ?? name])} when you type @`);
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
    const acts = mutating
      ? `Makes changes${outbound ? ' and sends data off this device' : ''}`
      : 'Sends data off this device';
    lines.push(`${acts} with the ${noun('tool', group)} ${quoted(group)}`);
  }

  const offered = values('capability');
  const offeredTools = values('tool', offered).map((name) => titles.tools[name] ?? name);
  if (offeredTools.length > 3) {
    lines.push(`Lets your other apps use ${offeredTools.length} tools`);
  } else if (offeredTools.length > 0) {
    lines.push(
      `Lets your other apps use the ${noun('tool', offeredTools)} ${quoted(offeredTools)}`,
    );
  }
  if (offered.some((f) => f === 'skills' || f.startsWith('skills:'))) {
    lines.push('Shares skills with your other apps');
  }
  const offeredEvents = values('event', offered);
  if (offeredEvents.length > 3) {
    lines.push(`Lets your other apps follow ${offeredEvents.length} events`);
  } else if (offeredEvents.length > 0) {
    lines.push(
      `Lets your other apps follow the ${noun('event', offeredEvents)} ${quoted(offeredEvents)}`,
    );
  }

  for (const id of values('recommends')) {
    lines.push(`Works with ${nameOf(id)}, which you can install at the same time`);
  }
  const formats = values('format');
  if (formats.length > 0) lines.push(`Reads ${listed(formats)} files`);
  const asks = values('ask').map((kind) => titles.asks[kind] ?? kind);
  if (asks.length > 0) lines.push(`Asks you with the ${noun('card', asks)} ${quoted(asks)}`);
  const triggers = values('trigger');
  for (const fact of values('hotkey', triggers)) {
    const [keys = '', ...flags] = fact.split(':');
    const pressed = keys === '-' ? 'keys you choose' : keysOf(keys);
    const hold = flags.includes('hold');
    const letGo = hold ? ', and knows when you let go' : '';
    lines.push(
      flags.includes('armed')
        ? `Hears ${pressed} in any program during a task${letGo}`
        : `Starts when you ${hold ? 'hold' : 'press'} ${pressed} in any program${letGo}`,
    );
  }
  for (const title of values('tray', triggers)) lines.push(`Adds ${quoted([title])} to the tray`);
  if (triggers.includes('inbound'))
    lines.push('Accepts requests from other programs on this device');
  if (triggers.includes('time')) lines.push('Starts on a schedule');
  if (triggers.includes('folder'))
    lines.push('Starts when files change in folders this app can access');
  for (const devices of values('device-in-use', triggers)) {
    lines.push(
      `Starts when another program starts or stops using your ${either(devices.split(','))}`,
    );
  }
  for (const fact of values('program', triggers)) {
    const [events = '', programs = ''] = fact.split(':');
    const which = programs === '*' ? 'any program' : either(programs.split(','));
    const what = events.split(',').map((e) => PROGRAM_EVENT_WORDS[e as ProgramEvent] ?? e);
    lines.push(`Starts when ${which} ${either(what)}`);
  }
  for (const filters of values('device', triggers)) {
    const devices = filters
      .split(',')
      .map((f) => (f.includes(':') ? f : `any device of vendor ${f}`));
    lines.push(`Starts when you connect or unplug ${either(devices)}`);
  }
  for (const events of values('system', triggers)) {
    const what = events.split(',').map((e) => SYSTEM_EVENT_WORDS[e as SystemEvent] ?? e);
    lines.push(`Starts when ${either(what)}`);
  }
  for (const fact of values('event', triggers)) {
    const [app = '', event = ''] = fact.split(':');
    lines.push(`Starts when ${nameOf(app)} reports ${quoted([event])}`);
  }
  return [...new Set(lines)];
}

/** The words a table holds for the keys given, in the table's order. */
function inOrder<K extends string>(table: Record<K, string>, held: string[]): string[] {
  return (Object.keys(table) as K[]).filter((key) => held.includes(key)).map((key) => table[key]);
}

/** What a manifest draws itself, which no consent fact states: the
 *  pages of its surfaces, each title named once. */
function drawnLines(manifest: Manifest): string[] {
  const pages = [...new Set((manifest.surfaces ?? []).map((s) => s.title))];
  if (pages.length === 0) return [];
  return [
    `Shows the ${noun('page', pages)} ${quoted(pages)}, which ${pages.length === 1 ? 'runs' : 'run'} code from this app and can look like part of Hearthscale`,
  ];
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

/** Choices as a sentence reads them: "a", "a or b", "a, b or c". */
function either(items: string[]): string {
  return items.length === 1
    ? items[0]!
    : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
}

/** Titles in quotation marks, as a sentence reads them. */
function quoted(items: string[]): string {
  return listed(items.map((item) => `“${item}”`));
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
