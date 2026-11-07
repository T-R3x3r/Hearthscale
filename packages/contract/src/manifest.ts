/**
 * The app manifest's rules in TypeScript, for the Marketplace's scan and
 * the store: the strict parser of `app.json`, the derived package kind,
 * the package-level checks, and the consent facts an enable card shows and
 * an installer compares with the listing. The `Manifest` type comes from
 * the Rust contract, and the parser is bound to it. The platform and
 * `hearthscale pack` check a manifest with the Rust copy of these rules,
 * in the same words.
 *
 * Every field beyond the five required ones is absent by default, and
 * absence means "none", never a substitute value. Unknown fields are
 * refused. The file stays free of Node imports: browser renderers import
 * it.
 */
import { z } from 'zod';
import type {
  AgentDefinition,
  Category,
  ManifestKind,
  Manifest,
  McpServerDeclaration,
  PaymentKind,
  Schemed,
  ToolDeclaration,
  ViewPermission,
} from './platform.ts';
import { PLATFORM_NAMES } from './names.ts';
import { schemaError, schemaProblem } from './schemas.ts';
import { discoverTask } from './session.ts';

/** Whether two types are the same type. */
type Same<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

/** A zod schema, accepted only when what it parses is exactly `T`, the
 *  generated type of the shape it checks, so the two cannot drift apart. */
export function exactly<T>() {
  return <S extends z.ZodType>(schema: S & (Same<z.output<S>, T> extends true ? unknown : never)) =>
    schema;
}

/** The major of the app manifest format. */
export const MANIFEST_API = 6;

/** An app id, a connector id: lowercase kebab-case, never an underscore,
 *  because the model-visible tool name `<id>_<tool>` splits at the first
 *  underscore. */
export const APP_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/** The words of an event name that is not lowercase kebab-case. */
const EVENT_WORDS = 'must be lowercase kebab-case, such as note-saved';

/** A tool name may keep an underscore: third-party MCP tool names use it. */
const TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

/** A tool a manifest names, for the app's own screens or for other apps,
 *  which one of the app's MCP servers may serve under an MCP name: a dot
 *  allowed, up to 128 characters. */
const HOST_TOOL_PATTERN = /^[a-zA-Z0-9_.-]{1,128}$/;

const AGENT_NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/** A host the core's relay may reach for an app, with an optional port. */
const NETWORK_HOST_PATTERN =
  /^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$/;

/** An entry of `environment.network`: a host as the relay matches it, or
 *  `*` alone, which covers every host. */
const NETWORK_ENTRY_PATTERN = new RegExp(`^\\*$|${NETWORK_HOST_PATTERN.source}`);

/** A setting's name: a key of the values object. */
const SETTING_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]*$/;

/** An environment variable a bundled MCP server reads. */
const ENV_NAME_PATTERN = /^[A-Z][A-Z0-9_]*$/;

/** A file extension as a surface opens it: a dot and lowercase letters or
 *  digits. */
const EXTENSION_PATTERN = /^\.[a-z0-9]+$/;

/** What a view surface opens in place of the system's own app: a file
 *  extension, or `https:` or `http:`, the web addresses of that scheme. */
const OPENED_PATTERN = /^(\.[a-z0-9]+|https?:)$/;

/** The core tools an agent names in `tools` to get them. */
const CORE_TOOL_NAMES = [
  'read',
  'write',
  'edit',
  'find',
  'grep',
  'bash',
  'generate',
  'spawn_agent',
  'message_agent',
  'wait_agents',
  'stop_agent',
  'ask',
  'tool_search',
  'tool_call',
  'exec',
  'exec_wait',
  'bash_wait',
  'workspace_open',
] as const;

export type CoreToolName = (typeof CORE_TOOL_NAMES)[number];

/** The core tools an agent gets another way, never by naming them, with
 *  that way. */
const GIVEN_CORE_TOOLS: Readonly<Record<string, string>> = {
  finish: 'declaring "result"',
  memory: 'naming "memory" in "roots"',
};

/** A kind word: a lowercase letter, then lowercase letters, digits and
 *  dashes; never `utility`, the word of a role. */
const KIND_WORD_PATTERN = /^(?!utility$)[a-z][a-z0-9-]*$/;
const KIND_WORDS =
  'must be a kind word: a lowercase letter, then lowercase letters, digits and dashes, and not utility';

/** A Hugging Face task word, such as `text-to-image`; never `required`, the
 *  flag that stands beside the tasks in a need's consent fact. */
const TASK_WORD_PATTERN = /^(?!required$)[a-z][a-z0-9-]*$/;

/** The well-known roots an agent may name; a project adds `project` on
 *  its own. */
const AGENT_ROOTS = ['home', 'workspace', 'memory'] as const;

/** The keys a manifest may name: the Rust `ACCELERATOR`. */
const ACCELERATOR_PATTERN = new RegExp(PLATFORM_NAMES.accelerator);

/** Keys a person may set for a hotkey beside a combination: the Rust
 *  `PERSON_KEYS`. */
export const PERSON_KEYS_PATTERN = new RegExp(PLATFORM_NAMES.personKeys);

/** Whether only the helper's hooks hold these keys. */
export const heldByHooks = (keys: string): boolean =>
  keys === 'Escape' || PERSON_KEYS_PATTERN.test(keys);

/** The file name of a program, with no folder: `zoom.exe`. It holds no
 *  comma or colon, which separate the values of a consent fact. */
// eslint-disable-next-line no-control-regex
const PROGRAM_PATTERN = /^[^\x00-\x1f\\/:*?"<>|,]{1,100}$/;

/** A USB or HID id: four lowercase hex digits. */
const HEX_WORD_PATTERN = /^[0-9a-f]{4}$/;
const HEX_WORD = 'must be four lowercase hex digits, such as 046d';

/** A USB class: two lowercase hex digits. */
const HEX_BYTE_PATTERN = /^[0-9a-f]{2}$/;
const HEX_BYTE = 'must be two lowercase hex digits, such as ff';

/** A GATT service as Web Bluetooth names it: its name in the Bluetooth
 *  registry, such as `heart_rate`, or its whole UUID in lowercase. */
const GATT_SERVICE_PATTERN =
  /^([a-z0-9_]+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const GATT_SERVICE =
  "must be a GATT service's name, such as heart_rate, or its whole UUID in lowercase";

/** The start of a device's name: no control character. */
// eslint-disable-next-line no-control-regex
const DEVICE_NAME_PATTERN = /^[^\x00-\x1f\x7f]*$/;

/** The namespaces `uses` may name: the backend's channel namespaces, the
 *  view extensions `VIEW_EXTENSIONS` lists, and `files.open`. A backend
 *  and a view reach `store`, `events`, `models`, `jobs` and `peers` alike,
 *  each only when its app names it here. An agent's core tools need no
 *  namespace here. */
const USES = [
  'sessions',
  'sessions.create',
  'secrets',
  'notifications',
  'readers',
  'roots',
  'net.ask',
  'exec',
  'catalogue',
  'surface',
  'store',
  'db',
  'events',
  'models',
  'jobs',
  'terminals',
  'files.open',
  'surfaces.open',
  'peers',
  'index',
  'capture.microphone',
  'capture.system-sound',
  'capture.program-sound',
  'capture.screen',
  'capture.window',
  'capture.camera',
  'desktop.context',
  'desktop.around',
  'desktop.actions',
  'desktop.overlay',
  'input.controller',
  'system.state',
] as const;

/** Where a surface appears: `rail` gives the app its rail button, which
 *  opens the surface in the focused tile; `tab` lists it in the launcher
 *  as a tab of a tile; `inline` draws it in a transcript, under the result
 *  of each of the app's tools whose `view` names it; `modal` draws it over
 *  a tile of its app when a view of the app opens it with
 *  `hearthscale/ui/open-modal`; `overlay` draws it over the person's
 *  other programs, in a window of its own that never takes the focus, when
 *  the app's backend shows it with `ctx.overlay.view`; `popover` draws it
 *  at the tray icon, whose menu opens it, until it loses the focus. */
const PLACEMENTS = ['rail', 'tab', 'inline', 'modal', 'overlay', 'popover'] as const;

/** What a view surface shows at an address the window opens it on,
 *  `/?path=<absolute path>`: `file`, a file of this machine in its folder;
 *  `change`, a file's change in the working tree of its git repository. */
const SHOWN = ['file', 'change'] as const;

/** The device capabilities a view may ask for by a word, each a consent
 *  fact, as the MCP Apps sandbox permissions name them. */
const VIEW_PERMISSIONS = ['camera', 'microphone', 'geolocation', 'clipboard-write'] as const;

const hexWord = z.string().regex(HEX_WORD_PATTERN, HEX_WORD);

/** What a view may use of the computer: a device capability by its word,
 *  or a family of devices with the filters that name the devices the
 *  person may pick for it. */
const permissionSchema = z.union([
  z.enum(VIEW_PERMISSIONS),
  z.strictObject({
    'device.hid': z
      .array(
        z.strictObject({
          vendorId: hexWord.exactOptional(),
          productId: hexWord.exactOptional(),
          usagePage: hexWord.exactOptional(),
          usage: hexWord.exactOptional(),
        }),
      )
      .min(1),
  }),
  z.strictObject({
    'device.usb': z
      .array(
        z.strictObject({
          vendorId: hexWord.exactOptional(),
          productId: hexWord.exactOptional(),
          classCode: z.string().regex(HEX_BYTE_PATTERN, HEX_BYTE).exactOptional(),
        }),
      )
      .min(1),
  }),
  z.strictObject({
    'device.serial': z
      .array(z.strictObject({ usbVendorId: hexWord, usbProductId: hexWord.exactOptional() }))
      .min(1),
  }),
  z.strictObject({
    'device.bluetooth': z
      .array(
        z.strictObject({
          services: z
            .array(z.string().regex(GATT_SERVICE_PATTERN, GATT_SERVICE))
            .min(1)
            .exactOptional(),
          // The Rust schema's `maxLength` counts code points, not the
          // UTF-16 units of `max`.
          namePrefix: z
            .string()
            .min(1)
            .refine((name) => [...name].length <= 100, {
              message: 'Too big: expected string to have <=100 characters',
            })
            .regex(DEVICE_NAME_PATTERN, 'holds a control character')
            .exactOptional(),
        }),
      )
      .min(1),
  }),
  z.strictObject({ 'device.midi': z.strictObject({ sysex: z.boolean().exactOptional() }) }),
]);

/** A value inside a consent fact, with the characters that separate a
 *  fact's parts written as `%` and their code: `%`, `,`, `:`, `+`, `=`
 *  and `/`. */
export function factValue(text: string): string {
  return text.replace(/[%,:+=/]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** A filter's fields as its consent fact names them, `<field>=<value>`
 *  joined by `+`, in the order the filter declares them. */
function filterFact(fields: [string, string | undefined][]): string {
  return fields
    .flatMap(([name, value]) => (value === undefined ? [] : [`${name}=${value}`]))
    .join('+');
}

/** The word a permission is written as: its own, or its family's. */
export function permissionWord(permission: ViewPermission): string {
  if (typeof permission === 'string') return permission;
  if ('device.hid' in permission) return 'device.hid';
  if ('device.usb' in permission) return 'device.usb';
  if ('device.serial' in permission) return 'device.serial';
  if ('device.bluetooth' in permission) return 'device.bluetooth';
  return 'device.midi';
}

/** What a permission's consent fact names after its word: a family's
 *  filters, or `sysex` for MIDI that takes system exclusive messages. */
function permissionParts(permission: ViewPermission): string[] {
  if (typeof permission === 'string') return [];
  if ('device.hid' in permission) {
    return permission['device.hid'].map((f) =>
      filterFact([
        ['vendorId', f.vendorId],
        ['productId', f.productId],
        ['usagePage', f.usagePage],
        ['usage', f.usage],
      ]),
    );
  }
  if ('device.usb' in permission) {
    return permission['device.usb'].map((f) =>
      filterFact([
        ['vendorId', f.vendorId],
        ['productId', f.productId],
        ['classCode', f.classCode],
      ]),
    );
  }
  if ('device.serial' in permission) {
    return permission['device.serial'].map((f) =>
      filterFact([
        ['usbVendorId', f.usbVendorId],
        ['usbProductId', f.usbProductId],
      ]),
    );
  }
  if ('device.bluetooth' in permission) {
    return permission['device.bluetooth'].map((f) =>
      filterFact([
        ['services', f.services?.join('/')],
        ['namePrefix', f.namePrefix === undefined ? undefined : factValue(f.namePrefix)],
      ]),
    );
  }
  return permission['device.midi'].sysex === true ? ['sysex'] : [];
}

/** A permission's consent fact: `permission:<word>`, with a family's
 *  filters after it, comma-separated, or `sysex` for MIDI that takes
 *  system exclusive messages. */
export function permissionFact(permission: ViewPermission): string {
  const parts = permissionParts(permission);
  return `permission:${permissionWord(permission)}${parts.length ? `:${parts.join(',')}` : ''}`;
}

/** The transcript's mark roles a tool or an onboarding row may name. */
export const CHAT_ICON_NAMES = [
  'back',
  'brain',
  'camera',
  'check',
  'chevron-down',
  'alert',
  'clock',
  'code',
  'eye',
  'globe',
  'hammer',
  'image',
  'keyboard',
  'click',
  'scroll',
  'search',
  'pen',
  'terminal',
  'x',
  'compact',
  'agent',
  'lightbulb',
  'music',
  'speech',
  'transcript',
  'connector',
  'question',
  'view',
] as const;

/** What a package is for: one to three per listing, from this list and
 *  no other. */
export const CATEGORIES = {
  chat: 'Chat and assistants',
  writing: 'Writing',
  coding: 'Coding and developer tools',
  research: 'Research and knowledge',
  notes: 'Notes and documents',
  productivity: 'Productivity and tasks',
  communication: 'Communication',
  data: 'Data and spreadsheets',
  finance: 'Finance',
  design: 'Design and images',
  audio: 'Audio and music',
  video: 'Video',
  games: 'Games',
  education: 'Education',
  health: 'Health',
  lifestyle: 'Lifestyle',
  automation: 'Automation',
  utilities: 'Utilities',
} as const satisfies Record<Category, string>;

export const CATEGORY_NAMES = Object.keys(CATEGORIES) as [Category, ...Category[]];

/** What a listing discloses about money, never a price: nothing is paid,
 *  something behind it is, or the whole of it is. */
const PAYMENT_KINDS = ['free', 'optional', 'paid'] as const;

export const PAYMENT_LABELS: Record<PaymentKind, string> = {
  free: 'Free',
  optional: 'Optional payment',
  paid: 'Paid',
};

/** One to three categories, each once. */
const categoriesSchema = z
  .array(z.enum(CATEGORY_NAMES))
  .min(1)
  .max(3)
  .refine((list) => new Set(list).size === list.length, { message: 'names a category twice' });

export const paymentSchema = z.enum(PAYMENT_KINDS);

/** The picture each scheme wears. */
export function perScheme(icon: Schemed): { light: string; dark: string } {
  return typeof icon === 'string' ? { light: icon, dark: icon } : icon;
}

/** A picture the platform lets out of the package beside its page:
 *  `icon.svg`, `icon.png` or a path under `assets/`. */
const servedPicture = z
  .string()
  .refine(
    (name) =>
      (name === 'icon.svg' || name === 'icon.png' || name.startsWith('assets/')) &&
      !name.includes('..'),
    { message: 'is not "icon.svg", "icon.png" or a path under "assets/"' },
  );

const schemedSchema = z.union([
  servedPicture,
  z.strictObject({ light: servedPicture, dark: servedPicture }),
]);

/** Whether a name is a relative path inside the package, forward slashes,
 *  never leaving it. */
function insidePackage(p: string): boolean {
  return !p.startsWith('/') && !/^[a-zA-Z]:/.test(p) && !p.split('/').includes('..');
}

/** A relative path inside the package. */
const packagePath = z
  .string()
  .min(1)
  .refine(insidePackage, { message: 'must be a relative path inside the package' });

/** The address of a `ui://` resource one of the app's MCP servers serves. */
const UI_RESOURCE_PATTERN = /^ui:\/\/\S+$/;

/** Whether an address is `https:`, or `http:` on this machine. */
function reachableUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

/** A JSON Schema object as a tool declares its input or output. */
const jsonSchema = z.record(z.string(), z.unknown());

const modelSchema = z.strictObject({
  kind: z.string().regex(KIND_WORD_PATTERN, KIND_WORDS),
  tools: z.boolean().exactOptional(),
  vision: z.boolean().exactOptional(),
  /** Models the author knows the agent runs well on, as a catalogue spells
   *  them; a preference in the pick, never a requirement. */
  recommend: z.array(z.string().min(1)).exactOptional(),
  sampling: z
    .strictObject({
      temperature: z.number().min(0).max(2).exactOptional(),
      topP: z.number().min(0).max(1).exactOptional(),
      maxTokens: z.number().int().positive().exactOptional(),
    })
    .exactOptional(),
  reasoning: z.enum(['none', 'auto', 'high']).exactOptional(),
});

const budgetSchema = z.strictObject({
  tokens: z.number().int().positive().exactOptional(),
  rounds: z.number().int().positive().exactOptional(),
});

const agentSchema = z.strictObject({
  name: z.string().min(1),
  description: z.string().min(1).max(300).exactOptional(),
  model: modelSchema,
  prompt: z.array(packagePath).exactOptional(),
  compaction: z.strictObject({ focus: z.string().min(1).max(2000) }).exactOptional(),
  skills: z.array(packagePath).exactOptional(),
  tools: z.array(z.string().regex(TOOL_NAME_PATTERN)).exactOptional(),
  roots: z.array(z.enum(AGENT_ROOTS)).exactOptional(),
  budget: budgetSchema.exactOptional(),
  projects: z.boolean().exactOptional(),
  /** The result a session of this agent answers through `finish`, when a
   *  helper's parent or an app started it: an object schema. */
  result: jsonSchema.exactOptional(),
});

const toolSchema = z.strictObject({
  name: z.string().regex(TOOL_NAME_PATTERN),
  title: z.string().min(1),
  description: z.string().min(1),
  input: jsonSchema,
  output: jsonSchema.exactOptional(),
  mutating: z.boolean(),
  outbound: z.boolean(),
  timeoutMs: z.number().int().positive().exactOptional(),
  /** The view that renders the tool's result: a view surface placed
   *  `inline`. */
  view: z.string().min(1).exactOptional(),
  icon: z.enum(CHAT_ICON_NAMES).exactOptional(),
  /** Who may call the tool, as MCP Apps names them: `model`, the agents;
   *  `app`, the app's own views; and `person`, a call a person's press or
   *  key started, with no agent on its way. Absent, the agents and the
   *  app's views. */
  visibility: z
    .array(z.enum(['model', 'app', 'person']))
    .min(1)
    .exactOptional(),
});

/** A right-click entry of the app's rail button: a call of one of the
 *  app's tools with these arguments, `{}` when absent. A result that names
 *  a view opens that view as a tab of the focused tile. */
const quickActionSchema = z.strictObject({
  title: z.string().min(1),
  tool: z.string().regex(HOST_TOOL_PATTERN),
  args: z.record(z.string(), z.unknown()).exactOptional(),
});

/** The fields every surface kind has. `icon` is the mark of the
 *  surface's tab and launcher row; absent, they show the app's icon. */
const surfaceFields = {
  id: z.string().regex(APP_ID_PATTERN),
  title: z.string().min(1),
  icon: schemedSchema.exactOptional(),
  placements: z.array(z.enum(PLACEMENTS)).min(1),
  quickActions: z.array(quickActionSchema).min(1).exactOptional(),
};

const surfaceSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('view'),
    ...surfaceFields,
    /** The view's document: a file in the package, or a `ui://` resource
     *  of one of the app's MCP servers. */
    entry: z
      .string()
      .min(1)
      .refine((e) => UI_RESOURCE_PATTERN.test(e) || insidePackage(e), {
        message: 'must be a relative path inside the package or a ui:// address',
      }),
    /** The tool the host calls when the surface opens, with `{}`, or with
     *  the `FileInput` of the file it opens; its result is the view's
     *  first tool result. Absent, the view receives the tool input
     *  alone. */
    tool: z.string().regex(HOST_TOOL_PATTERN).exactOptional(),
    /** The file extensions the view opens, in a tab, in place of the
     *  system's own app; with `https:` and `http:`, the web addresses of
     *  those schemes, each as the web page of a new tab of the view, which
     *  makes the app one the person may pick as their browser. */
    opens: z
      .array(z.string().regex(OPENED_PATTERN, 'is not a dot and an extension, or https: or http:'))
      .min(1)
      .exactOptional(),
    /** What the view shows at an address: a file a turn changed opens in
     *  the one usable app whose view shows its change when the working
     *  tree of its repository holds one, and in the one whose view shows
     *  files when it does not. */
    shows: z.array(z.enum(SHOWN)).min(1).exactOptional(),
  }),
  z.strictObject({
    kind: z.literal('web'),
    ...surfaceFields,
    /** The page the surface opens on: an `https:` address, or `http:` on
     *  this machine, whose host `environment.network` covers. */
    entry: z.string().refine(reachableUrl, { message: 'is not an https: address' }),
    /** Local storage the page finds at each load: on the origin of
     *  `entry`, each key holds its value before the page's own scripts
     *  run, so a setting the site keeps there, such as its theme, is the
     *  app's. */
    storage: z.record(z.string(), z.string()).exactOptional(),
  }),
]);

/** The words of one setting: its label, and the tooltip of its row. */
const settingWords = {
  title: z.string().min(1),
  description: z.string().min(1).exactOptional(),
};

/** One setting as a JSON Schema property. `default` is the value the
 *  platform holds until the person changes it. */
const settingSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('boolean'), ...settingWords, default: z.boolean() }),
  z.strictObject({
    type: z.literal('string'),
    ...settingWords,
    enum: z.array(z.string()).min(1).exactOptional(),
    minLength: z.number().int().nonnegative().exactOptional(),
    maxLength: z.number().int().nonnegative().exactOptional(),
    pattern: z.string().min(1).exactOptional(),
    optionsFrom: z.string().regex(HOST_TOOL_PATTERN).exactOptional(),
    multiline: z.boolean().exactOptional(),
    placeholder: z.string().min(1).exactOptional(),
    default: z.string(),
  }),
  z.strictObject({
    type: z.literal('array'),
    ...settingWords,
    items: z.strictObject({
      type: z.literal('string'),
      maxLength: z.number().int().positive().exactOptional(),
    }),
    maxItems: z.number().int().nonnegative().exactOptional(),
    placeholder: z.string().min(1).exactOptional(),
    default: z.array(z.string()),
  }),
  z.strictObject({
    type: z.literal('number'),
    ...settingWords,
    minimum: z.number().exactOptional(),
    maximum: z.number().exactOptional(),
    multipleOf: z.number().positive().exactOptional(),
    default: z.number(),
  }),
  z.strictObject({
    type: z.literal('integer'),
    ...settingWords,
    minimum: z.number().int().exactOptional(),
    maximum: z.number().int().exactOptional(),
    multipleOf: z.number().int().positive().exactOptional(),
    default: z.number().int(),
  }),
]);

/** One row of a settings group: a setting by its name, or a button that
 *  calls one of the app's tools with `{}`. A tool whose result names a
 *  view opens that view in a modal over the settings; any other shows its
 *  text in a tooltip of the button. */
const settingsConfirmSchema = z.strictObject({
  title: z.string().min(1),
  body: z.string().min(1),
});

const settingsItemSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('property'),
    property: z.string().min(1),
    when: z.strictObject({ property: z.string().min(1), is: z.unknown() }).exactOptional(),
    actions: z
      .array(
        z.strictObject({
          tool: z.string().regex(HOST_TOOL_PATTERN),
          title: z.string().min(1),
          confirm: settingsConfirmSchema.exactOptional(),
        }),
      )
      .min(1)
      .exactOptional(),
  }),
  z.strictObject({
    kind: z.literal('tool'),
    tool: z.string().regex(HOST_TOOL_PATTERN),
    title: z.string().min(1),
    confirm: settingsConfirmSchema.exactOptional(),
  }),
]);

/** The app's settings: a JSON Schema object of booleans, strings and
 *  numbers, which the platform stores and hands to the app's backend and
 *  views, and the groups the settings page draws them in. With `layout`,
 *  every setting sits in exactly one group; without it, the settings show
 *  in the order the schema declares them. */
const settingsSchema = z.strictObject({
  schema: z.strictObject({
    type: z.literal('object'),
    properties: z
      .record(z.string().regex(SETTING_NAME_PATTERN, 'is not a setting name'), settingSchema)
      .refine((p) => Object.keys(p).length > 0, { message: 'declares no setting' }),
  }),
  layout: z
    .array(z.strictObject({ title: z.string().min(1), items: z.array(settingsItemSchema).min(1) }))
    .min(1)
    .exactOptional(),
});

/** One MCP server the app brings: a remote server by its address, or a
 *  JavaScript file in the package the platform runs in the app's
 *  environment, with the environment variables it reads, each a secret the
 *  person enters. Its tools, `ui://` views and resources are the app's. */
const mcpServerSchema = z.union(
  [
    z.strictObject({
      url: z.string(),
      /** The sign-in of a server that publishes no OAuth metadata. */
      oauth: z
        .strictObject({
          clientId: z.string(),
          endpoints: z.strictObject({
            authorization: z.string().exactOptional(),
            token: z.string(),
            device: z.string().exactOptional(),
          }),
          scopes: z.array(z.string()).exactOptional(),
        })
        .exactOptional(),
    }),
    z.strictObject({ entry: z.string(), env: z.array(z.string()).exactOptional() }),
  ],
  { error: 'is { "url" } or { "entry", "env" }' },
);

/** An account the app uses: its kind, the OAuth scopes the app asks for
 *  beyond the kind's own, and why, as the person reads it. */
const accountNeedSchema = z.strictObject({
  provider: z.string().regex(APP_ID_PATTERN),
  scopes: z.array(z.string()).exactOptional(),
  purpose: z.string(),
});

/** A kind of account a package adds: one that signs in with OAuth, or one
 *  the person fills in, and the servers every account of it reaches. */
const accountProviderSchema = z.strictObject({
  id: z.string().regex(APP_ID_PATTERN),
  name: z.string().min(1),
  kind: z.enum(['oauth', 'fields']),
  oauth: z
    .strictObject({
      issuer: z.string(),
      authorization: z.string(),
      token: z.string(),
      revocation: z.string().exactOptional(),
      userinfo: z.string(),
      clientId: z.string(),
      clientSecret: z.string().exactOptional(),
      scopes: z.array(z.string()),
      params: z.record(z.string(), z.string()).exactOptional(),
    })
    .exactOptional(),
  fields: z
    .array(
      z.strictObject({
        name: z.string().regex(/^[a-z][a-zA-Z0-9]*$/),
        label: z.string().min(1),
        kind: z.enum(['text', 'secret', 'host', 'url']),
        optional: z.boolean().exactOptional(),
      }),
    )
    .exactOptional(),
  hosts: z.array(z.string().regex(NETWORK_ENTRY_PATTERN, 'is not a host[:port] or "*"')),
});

const onboardingCardSchema = z.strictObject({
  title: z.string().min(1),
  text: z.string().exactOptional(),
  image: servedPicture.exactOptional(),
  rows: z
    .array(z.strictObject({ icon: z.enum(CHAT_ICON_NAMES), title: z.string(), text: z.string() }))
    .exactOptional(),
  /** A model this computer's Server lists, by the id its device row gives
   *  it, or a file of a Hugging Face repository to install there. */
  download: z
    .union([
      z.string(),
      z.strictObject({ best: z.string().regex(KIND_WORD_PATTERN, KIND_WORDS) }),
      z.strictObject({
        kind: z.string().regex(KIND_WORD_PATTERN, KIND_WORDS),
        repo: z.string(),
        file: z.string(),
        projector: z.string().exactOptional(),
        companions: z
          .array(
            z.strictObject({
              role: z.string(),
              repo: z.string(),
              file: z.string(),
              installed: z
                .strictObject({
                  modelId: z.string(),
                  path: z.string(),
                  source: z.strictObject({
                    type: z.string(),
                    repo: z.string(),
                    revision: z.string(),
                  }),
                  sha256: z.string(),
                  sizeBytes: z.number(),
                })
                .exactOptional(),
            }),
          )
          .exactOptional(),
      }),
    ])
    .exactOptional(),
});

const manifestSchema = exactly<Manifest>()(
  z.strictObject({
    /** The address of this schema, for an editor's completion; nothing in
     *  Hearthscale reads it. */
    $schema: z.string().exactOptional(),
    id: z.string().regex(APP_ID_PATTERN, 'must be lowercase kebab-case without an underscore'),
    name: z.string().min(1),
    /** Semver, shown and never interpreted. */
    version: z.string().min(1),
    api: z.literal(MANIFEST_API, {
      error: `must be ${MANIFEST_API}, the api of this Hearthscale; an app built for an earlier api has to be rebuilt, and one built for a later api needs a newer Hearthscale`,
    }),
    description: z.string().min(1),
    icon: schemedSchema.exactOptional(),
    license: z.string().min(1).exactOptional(),
    categories: categoriesSchema.exactOptional(),
    payment: paymentSchema.exactOptional(),
    author: z.string().min(1).exactOptional(),
    environment: z
      .strictObject({
        kind: z.enum(['process', 'vm']),
        /** The hosts the app reaches: its backend through the relay, its
         *  views and its web surfaces. Each is a consent fact. */
        network: z
          .array(z.string().regex(NETWORK_ENTRY_PATTERN, 'is not a host[:port] or "*"'))
          .exactOptional(),
        /** The ports of this computer's loopback the backend listens on,
         *  for programs on this computer to connect to. Each is a consent
         *  fact, and a backend that listens is a service. */
        listen: z.array(z.number().int().min(1024).max(65535)).exactOptional(),
        lifetime: z.literal('service').exactOptional(),
      })
      .exactOptional(),
    agent: agentSchema.exactOptional(),
    agents: z.record(z.string().regex(AGENT_NAME_PATTERN), agentSchema).exactOptional(),
    models: z
      .record(
        z.string().regex(KIND_WORD_PATTERN, KIND_WORDS),
        z.strictObject({
          required: z.boolean(),
          /** The setting that holds the device this kind of model hears, which
           *  its test on the app's page opens. */
          input: z.string().min(1).exactOptional(),
          /** The tool that says which of a search's models the app recommends: it
           *  takes `{ languages, models }` and answers `{ recommended: [{ repo,
           *  word }] }`, the one it recommends most first. It runs with no press. */
          recommend: z.string().min(1).exactOptional(),
          /** The Hugging Face tasks the kind's card states, every one of
           *  them. */
          tasks: z.array(z.string().regex(TASK_WORD_PATTERN)).min(1).exactOptional(),
        }),
      )
      .exactOptional(),
    tools: z.array(toolSchema).exactOptional(),
    capabilities: z
      .strictObject({
        /** The tools other apps' agents reach: declared ones, or ones the
         *  app's MCP servers serve. */
        tools: z.array(z.string().regex(HOST_TOOL_PATTERN)).exactOptional(),
        skills: z.array(packagePath).exactOptional(),
        /** The events the app's backend publishes with
         *  `ctx.events.publish`, which other apps hear through an `event`
         *  trigger. Each is a consent fact. */
        events: z
          .array(
            z.strictObject({
              name: z.string().regex(APP_ID_PATTERN, EVENT_WORDS),
              description: z.string().min(1).max(300),
              data: jsonSchema,
            }),
          )
          .min(1)
          .exactOptional(),
      })
      .exactOptional(),
    /** The questions the app's backend raises from inside a tool call, by
     *  kind, each with the title its card shows: a sign-in, a handoff. */
    asks: z
      .array(z.strictObject({ kind: z.string().regex(APP_ID_PATTERN), title: z.string().min(1) }))
      .exactOptional(),
    /** The person's accounts the app uses, by kind: the person attaches
     *  each, and the app reads its credential, never its sign-in. */
    accounts: z.array(accountNeedSchema).exactOptional(),
    /** Kinds of account the package adds to the ones Hearthscale names. */
    providers: z.array(accountProviderSchema).exactOptional(),
    /** The file formats the app's backend turns into text for the read
     *  tool, each an id and the extensions it claims. */
    formats: z
      .array(
        z.strictObject({
          id: z.string().regex(APP_ID_PATTERN),
          extensions: z.array(z.string().regex(EXTENSION_PATTERN)).min(1),
        }),
      )
      .exactOptional(),
    /** The events that start the app's backend and reach its
     *  `ctx.triggers.on(name)`, each a consent fact. */
    triggers: z
      .array(
        z.discriminatedUnion('kind', [
          z.strictObject({
            kind: z.literal('hotkey'),
            name: z.string().regex(APP_ID_PATTERN),
            keys: z
              .string()
              .regex(ACCELERATOR_PATTERN, 'must be keys such as Ctrl+Shift+Space')
              .exactOptional(),
            hold: z.boolean().exactOptional(),
            armed: z.boolean().exactOptional(),
          }),
          z.strictObject({
            kind: z.literal('tray'),
            name: z.string().regex(APP_ID_PATTERN),
            title: z.string().min(1).max(60),
          }),
          z.strictObject({ kind: z.literal('inbound'), name: z.string().regex(APP_ID_PATTERN) }),
          z.strictObject({ kind: z.literal('time'), name: z.string().regex(APP_ID_PATTERN) }),
          z.strictObject({ kind: z.literal('folder'), name: z.string().regex(APP_ID_PATTERN) }),
          z.strictObject({
            kind: z.literal('device-in-use'),
            name: z.string().regex(APP_ID_PATTERN),
            devices: z.array(z.enum(['microphone', 'camera'])).min(1),
          }),
          z.strictObject({
            kind: z.literal('program'),
            name: z.string().regex(APP_ID_PATTERN),
            programs: z
              .array(
                z
                  .string()
                  .regex(PROGRAM_PATTERN, "must be a program's file name, such as zoom.exe"),
              )
              .min(1)
              .exactOptional(),
            events: z.array(z.enum(['start', 'end', 'front'])).min(1),
          }),
          z.strictObject({
            kind: z.literal('device'),
            name: z.string().regex(APP_ID_PATTERN),
            filters: z
              .array(
                z.strictObject({
                  vendorId: z.string().regex(HEX_WORD_PATTERN, HEX_WORD),
                  productId: z.string().regex(HEX_WORD_PATTERN, HEX_WORD).exactOptional(),
                }),
              )
              .min(1),
          }),
          z.strictObject({
            kind: z.literal('system'),
            name: z.string().regex(APP_ID_PATTERN),
            events: z
              .array(
                z.enum(['idle', 'active', 'lock', 'unlock', 'sleep', 'wake', 'power', 'network']),
              )
              .min(1),
            idleSeconds: z.number().int().min(1).max(86400).exactOptional(),
          }),
          z.strictObject({
            kind: z.literal('event'),
            name: z.string().regex(APP_ID_PATTERN),
            app: z
              .string()
              .regex(APP_ID_PATTERN, 'must be lowercase kebab-case without an underscore'),
            event: z.string().regex(APP_ID_PATTERN, EVENT_WORDS),
          }),
        ]),
      )
      .min(1)
      .exactOptional(),
    uses: z.array(z.enum(USES)).exactOptional(),
    recommends: z.array(z.string().regex(APP_ID_PATTERN)).exactOptional(),
    onboarding: z
      .strictObject({
        version: z.number().int().positive(),
        cards: z.array(onboardingCardSchema).min(1),
      })
      .exactOptional(),
    /** What the app shows in tiles, in the rail and in transcripts. */
    surfaces: z.array(surfaceSchema).min(1).exactOptional(),
    settings: settingsSchema.exactOptional(),
    /** The tool that answers the composer's `@` list with the app's items:
     *  it takes `MentionSearch` and answers `MentionResult` as its
     *  structured result. A consent fact: the person's `@` runs it at
     *  every level. */
    mentions: z.strictObject({ tool: z.string().regex(HOST_TOOL_PATTERN) }).exactOptional(),
    mcp: z.array(mcpServerSchema).min(1).exactOptional(),
    permissions: z.array(permissionSchema).min(1).exactOptional(),
    /** Sample prompts the app's Marketplace listing shows. */
    examples: z.array(z.string().min(1)).min(1).exactOptional(),
  }),
);

/** One problem in words, prefixed by the path that has it. */
function issueWords(issue: z.core.$ZodIssue): string {
  const path = issue.path.map(String).join('.');
  return path ? `"${path}" ${issue.message}` : issue.message;
}

/** The value a schema accepts, or an error that names the file and every
 *  problem with it. */
export function parsed<T extends z.ZodType>(schema: T, file: string, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new Error(`${file}: ${result.error.issues.map(issueWords).join('; ')}`);
  return result.data;
}

const namedCoreTools = new Set<string>(CORE_TOOL_NAMES);
/** Every core tool's name, which no app tool may take. */
const coreNames = new Set<string>([...CORE_TOOL_NAMES, ...Object.keys(GIVEN_CORE_TOOLS)]);

/** The checks the schema cannot express: names that refer to other names
 *  in the same manifest, and collisions with the core's names. */
function crossChecks(m: Manifest): string[] {
  const problems: string[] = [];
  const own = new Set<string>();
  for (const tool of m.tools ?? []) {
    if (coreNames.has(tool.name)) problems.push(`tool "${tool.name}" takes a core tool's name`);
    if (own.has(tool.name)) problems.push(`tool "${tool.name}" is declared twice`);
    own.add(tool.name);
  }
  for (const tool of m.tools ?? []) {
    if (tool.view !== undefined) {
      const surface = m.surfaces?.find((s) => s.id === tool.view);
      if (surface?.kind !== 'view') {
        problems.push(`tool "${tool.name}" names the view "${tool.view}", which is not declared`);
      } else if (!surface.placements.includes('inline')) {
        problems.push(
          `tool "${tool.name}" names the surface "${tool.view}", which is not placed inline`,
        );
      }
    }
    const input = schemaError(tool.input);
    if (input)
      problems.push(`tool "${tool.name}" declares an "input" that does not compile: ${input}`);
    // A structured result is one object, as MCP carries it.
    if (tool.output !== undefined && tool.output.type !== 'object') {
      problems.push(`tool "${tool.name}" declares an "output" that is not an object schema`);
    }
    const output = tool.output && schemaError(tool.output);
    if (output) {
      problems.push(`tool "${tool.name}" declares an "output" that does not compile: ${output}`);
    }
  }
  const viewOnly = new Set(
    (m.tools ?? []).flatMap((t) =>
      t.visibility && !t.visibility.includes('model') && !t.visibility.includes('person')
        ? [t.name]
        : [],
    ),
  );
  // An app with MCP servers may offer any name, since those servers list
  // their tools only when they run.
  for (const name of m.capabilities?.tools ?? []) {
    if (!own.has(name) && m.mcp === undefined)
      problems.push(`"capabilities.tools" offers "${name}", which is not declared`);
    if (viewOnly.has(name)) {
      problems.push(`"capabilities.tools" offers "${name}", which only the app's views may call`);
    }
    if (coreNames.has(`${m.id}_${name}`)) {
      problems.push(
        `"capabilities.tools" offers "${name}", whose name ${m.id}_${name} is a core tool's`,
      );
    }
  }
  const events = m.capabilities?.events ?? [];
  problems.push(
    ...twice(
      events.map((e) => e.name),
      '"capabilities.events"',
    ),
  );
  for (const event of events) {
    if (own.has(event.name) || (m.capabilities?.tools ?? []).includes(event.name)) {
      problems.push(`event "${event.name}" takes the name of one of the app's tools`);
    }
    const data = schemaError(event.data);
    if (data) {
      problems.push(`event "${event.name}" declares a "data" that does not compile: ${data}`);
    }
  }
  if (events.length > 0 && m.environment === undefined) {
    problems.push(
      '"capabilities.events" needs an "environment" for the backend that publishes them',
    );
  }
  if ((m.tools?.length ?? 0) > 0 && m.environment === undefined) {
    problems.push('"tools" needs an "environment" for the backend that implements them');
  }
  const agents: [string, AgentDefinition][] = [];
  if (m.agent) agents.push(['agent', m.agent]);
  for (const [name, block] of Object.entries(m.agents ?? {}))
    agents.push([`agents.${name}`, block]);
  for (const [where, block] of agents) {
    for (const name of block.tools ?? []) {
      const given = GIVEN_CORE_TOOLS[name];
      if (given) {
        problems.push(`"${where}.tools" names "${name}", which an agent gets by ${given}`);
      } else if (!namedCoreTools.has(name) && !own.has(name)) {
        problems.push(
          `"${where}.tools" names "${name}", which is neither a core tool nor declared`,
        );
      } else if (viewOnly.has(name)) {
        problems.push(`"${where}.tools" names "${name}", which only the app's views may call`);
      }
    }
    if (block.result !== undefined && block.result.type !== 'object') {
      problems.push(`"${where}.result" is not an object schema`);
    }
    const result = block.result && schemaError(block.result);
    if (result) problems.push(`"${where}.result" does not compile: ${result}`);
    if (block.projects && where !== 'agent') {
      problems.push(`"${where}.projects": only the default agent files sessions into projects`);
    }
  }
  if (m.agents && !m.agent) problems.push('"agents" needs a default "agent" beside it');
  problems.push(...surfaceChecks(m, own), ...settingsChecks(m, own));
  if (m.mentions) problems.push(...toolNamed(m, own, '"mentions.tool"', m.mentions.tool));
  problems.push(...networkChecks(m), ...mcpChecks(m), ...permissionChecks(m));
  problems.push(...accountChecks(m));
  problems.push(...triggerChecks(m));
  problems.push(...onboardingChecks(m));
  return problems;
}

/** A problem for each introduction card that asks for the best model of a
 *  kind no Discover search lists. */
function onboardingChecks(m: Manifest): string[] {
  return (m.onboarding?.cards ?? []).flatMap((card) => {
    const wanted = card.download;
    return typeof wanted === 'object' && 'best' in wanted && discoverTask(wanted.best) === null
      ? [
          `the onboarding card "${card.title}" asks for the best ${wanted.best} model, which no search lists`,
        ]
      : [];
  });
}

/** The problems of the permissions: one named twice, a filter that names
 *  no field, a product without its vendor, a usage without its usage
 *  page, and a filter one family names twice. */
function permissionChecks(m: Manifest): string[] {
  const permissions = m.permissions ?? [];
  const problems = twice(permissions.map(permissionWord), '"permissions"');
  for (const permission of permissions) {
    if (typeof permission === 'string' || 'device.midi' in permission) continue;
    const place = `"${permissionWord(permission)}"`;
    const named = (empty: boolean, product: boolean, usage: boolean) => {
      if (empty) problems.push(`${place} names a filter with no field`);
      if (product) problems.push(`${place} names a productId without its vendorId`);
      if (usage) problems.push(`${place} names a usage without its usagePage`);
    };
    const parts = permissionParts(permission);
    if ('device.hid' in permission) {
      permission['device.hid'].forEach((f, i) =>
        named(
          parts[i] === '',
          f.productId !== undefined && f.vendorId === undefined,
          f.usage !== undefined && f.usagePage === undefined,
        ),
      );
    } else if ('device.usb' in permission) {
      permission['device.usb'].forEach((f, i) =>
        named(parts[i] === '', f.productId !== undefined && f.vendorId === undefined, false),
      );
    } else if ('device.bluetooth' in permission) {
      parts.forEach((part) => named(part === '', false, false));
    }
    problems.push(...twice(parts, place));
  }
  return problems;
}

/** The keys no hotkey may take, by the modifiers held with them: the
 *  combinations programs use to edit text and the system uses to switch
 *  and close windows. `primary` stands for Control, Command and Super,
 *  each of which a system reads as its editing modifier. */
const TAKEN_KEYS: [string, string][] = [
  [
    'primary',
    'a c f n o p q r s t v w x y z tab enter backspace delete insert escape left right up down home end',
  ],
  ['primary+shift', 'z tab escape'],
  ['alt', 'tab f4 space escape left right'],
  ['alt+shift', 'tab'],
  ['alt+primary', 'delete'],
];

/** The problems of the triggers: a name declared twice, a hotkey that
 *  takes keys other programs need, a value one trigger's list names
 *  twice, and a system trigger whose `idleSeconds` and its `idle` and
 *  `active` events do not come together. */
function triggerChecks(m: Manifest): string[] {
  const triggers = m.triggers ?? [];
  const problems = twice(
    triggers.map((t) => t.name),
    '"triggers"',
  );
  for (const trigger of triggers) {
    const place = `trigger "${trigger.name}"`;
    switch (trigger.kind) {
      case 'hotkey': {
        if (trigger.keys !== undefined && heldByHooks(trigger.keys)) {
          if (trigger.armed !== false) {
            problems.push(
              `${place} names ${trigger.keys} alone, which only a hotkey with "armed": false holds`,
            );
          }
          break;
        }
        const why = trigger.keys === undefined ? null : hotkeyProblem(trigger.keys);
        if (why) problems.push(`${place} names ${trigger.keys}, ${why}`);
        break;
      }
      case 'device-in-use':
        problems.push(...twice(trigger.devices, place));
        break;
      case 'program':
        problems.push(...twice(trigger.events, place));
        problems.push(
          ...twice(
            (trigger.programs ?? []).map((p) => p.toLowerCase()),
            place,
          ),
        );
        break;
      case 'device':
        problems.push(...twice(trigger.filters.map(filterWords), place));
        break;
      case 'system': {
        problems.push(...twice(trigger.events, place));
        const idle = trigger.events.some((e) => e === 'idle' || e === 'active');
        if (idle && trigger.idleSeconds === undefined) {
          problems.push(`${place} hears idle or active and names no "idleSeconds"`);
        } else if (!idle && trigger.idleSeconds !== undefined) {
          problems.push(`${place} names "idleSeconds" and hears neither idle nor active`);
        }
        break;
      }
    }
  }
  return problems;
}

/** A device filter as its consent fact names it: `<vendor>` or
 *  `<vendor>:<product>`. */
function filterWords(filter: { vendorId: string; productId?: string }): string {
  return filter.productId === undefined
    ? filter.vendorId
    : `${filter.vendorId}:${filter.productId}`;
}

/** Why a hotkey may not take its keys, if it may not. */
function hotkeyProblem(keys: string): string | null {
  const words = keys.toLowerCase().split('+');
  const last = words.pop() ?? '';
  const key = last === 'return' ? 'enter' : last === 'esc' ? 'escape' : last;
  const held = [
    ...new Set(
      words.map((word) =>
        word === 'shift' || word === 'altgr'
          ? word
          : word === 'alt' || word === 'option'
            ? 'alt'
            : 'primary',
      ),
    ),
  ].sort();
  if (held.every((m) => m === 'shift' || m === 'altgr')) return 'which types text in every program';
  const modifiers = held.join('+');
  return TAKEN_KEYS.some(([taken, list]) => taken === modifiers && list.split(' ').includes(key))
    ? 'which other programs or the system use'
    : null;
}

/** A problem when `name` is not a tool the host may call for the app's
 *  own screens: one it declares in `tools` that its views may call, or,
 *  for an app with MCP servers, any name, since those servers list their
 *  tools only when they run. */
function toolNamed(m: Manifest, own: Set<string>, where: string, name: string): string[] {
  const tool = m.tools?.find((t) => t.name === name);
  if (tool?.visibility && !tool.visibility.includes('app') && !tool.visibility.includes('person')) {
    return [`${where} names "${name}", which only agents may call`];
  }
  if (own.has(name) || m.mcp !== undefined) return [];
  return [`${where} names "${name}", which is not declared`];
}

/** A problem when `name` is not a tool a setting's picker may list its values
 *  from: it runs with no press, so it is one the app declares, its screens may
 *  call, and that neither changes anything nor reaches out. */
function listToolProblem(m: Manifest, who: string, name: string): string | null {
  const place = `${who} names "${name}"`;
  const tool = m.tools?.find((t) => t.name === name);
  if (!tool) return `${place}, which is not declared`;
  if (tool.mutating || tool.outbound) {
    return `${place}, which changes something or reaches out: a list runs with no press`;
  }
  return tool.visibility && !tool.visibility.includes('app')
    ? `${place}, which the app's screens may not call`
    : null;
}

/** A problem for each value a list holds more than once. */
function twice(list: readonly string[] | undefined, where: string): string[] {
  const seen = new Set<string>();
  const problems: string[] = [];
  for (const value of list ?? []) {
    if (seen.has(value)) problems.push(`${where} names "${value}" twice`);
    seen.add(value);
  }
  return problems;
}

function surfaceChecks(m: Manifest, own: Set<string>): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const opened = new Map<string, string>();
  const rail: string[] = [];
  for (const surface of m.surfaces ?? []) {
    const where = `surface "${surface.id}"`;
    if (ids.has(surface.id)) problems.push(`${where} is declared twice`);
    ids.add(surface.id);
    problems.push(...twice(surface.placements, `${where} "placements"`));
    if (surface.placements.includes('rail')) rail.push(surface.id);
    if (surface.placements.includes('inline') && surface.kind !== 'view') {
      problems.push(`${where} is placed inline, which only a view is`);
    } else if (
      surface.placements.includes('inline') &&
      !m.tools?.some((t) => t.view === surface.id)
    ) {
      problems.push(`${where} is placed inline, and no tool names it as its "view"`);
    }
    if (surface.placements.includes('modal') && surface.kind !== 'view') {
      problems.push(`${where} is placed in a modal, which only a view is`);
    }
    if (surface.placements.includes('overlay') && surface.kind !== 'view') {
      problems.push(`${where} is placed in an overlay, which only a view is`);
    } else if (
      surface.placements.includes('overlay') &&
      !(m.uses ?? []).includes('desktop.overlay')
    ) {
      problems.push(`${where} is placed in an overlay, and "uses" names no "desktop.overlay"`);
    }
    if (surface.placements.includes('popover') && surface.kind !== 'view') {
      problems.push(`${where} is placed in a popover, which only a view is`);
    }
    if (surface.quickActions && !surface.placements.includes('rail')) {
      problems.push(`${where} has quick actions and no "rail" placement to offer them in`);
    }
    for (const action of surface.quickActions ?? []) {
      problems.push(...toolNamed(m, own, `${where} quick action "${action.title}"`, action.tool));
    }
    if (surface.kind === 'view') {
      if (UI_RESOURCE_PATTERN.test(surface.entry) && m.mcp === undefined) {
        problems.push(`${where} names ${surface.entry}, and the app declares no "mcp" server`);
      }
      if (surface.tool !== undefined) {
        problems.push(...toolNamed(m, own, `${where} "tool"`, surface.tool));
      }
      if (surface.opens && !surface.placements.includes('tab')) {
        problems.push(`${where} opens files and has no "tab" placement to show them in`);
      }
      if (
        surface.shows &&
        !surface.placements.includes('tab') &&
        !surface.placements.includes('rail')
      ) {
        problems.push(
          `${where} shows files or changes and has no "rail" or "tab" placement to show them in`,
        );
      }
      for (const extension of surface.opens ?? []) {
        const other = opened.get(extension);
        if (other !== undefined) {
          problems.push(`${where} opens ${extension}, which surface "${other}" opens`);
        }
        opened.set(extension, surface.id);
      }
    }
    if (surface.kind === 'web') {
      const url = new URL(surface.entry);
      const port = Number(url.port) || (url.protocol === 'https:' ? 443 : 80);
      if (!networkCovers(m.environment?.network ?? [], url.hostname, port)) {
        problems.push(`${where} opens on ${url.host}, which "environment.network" does not name`);
      }
    }
  }
  if (rail.length > 1) {
    problems.push(`surfaces ${rail.map((id) => `"${id}"`).join(', ')} all take the rail; one may`);
  }
  return problems;
}

/** Whether `environment.network` names a host: `*`, the host itself, a
 *  `*.` entry over it, each with the port when the entry names one. */
export function networkCovers(network: string[], host: string, port: number): boolean {
  return network.some((entry) => {
    if (entry === '*') return true;
    const at = entry.lastIndexOf(':');
    const name = at === -1 ? entry : entry.slice(0, at);
    if (at !== -1 && Number(entry.slice(at + 1)) !== port) return false;
    return name.startsWith('*.') ? host.endsWith(name.slice(1)) : host === name;
  });
}

function settingsChecks(m: Manifest, own: Set<string>): string[] {
  const problems: string[] = [];
  for (const [kind, need] of Object.entries(m.models ?? {})) {
    if (need.recommend !== undefined) {
      const wrong = listToolProblem(m, `the ${kind} model`, need.recommend);
      if (wrong) problems.push(wrong);
    }
    if (need.input !== undefined && !(m.settings && need.input in m.settings.schema.properties)) {
      problems.push(`the ${kind} model names the input "${need.input}", which is not a setting`);
    }
  }
  if (!m.settings) return problems;
  const { schema, layout } = m.settings;
  const names = Object.keys(schema.properties);
  const declared = { type: schema.type, properties: schema.properties };
  const compiled = schemaError(declared);
  if (compiled) {
    problems.push(`"settings.schema" does not compile: ${compiled}`);
  } else {
    const defaults = Object.fromEntries(
      names.map((name) => [name, schema.properties[name]!.default]),
    );
    const wrong = schemaProblem(declared, defaults, 'the defaults');
    if (wrong) problems.push(`"settings.schema": ${wrong}`);
  }
  for (const [name, setting] of Object.entries(schema.properties)) {
    if (setting.type !== 'string' || setting.optionsFrom === undefined) continue;
    if (setting.enum) problems.push(`setting "${name}" names both "enum" and "optionsFrom"`);
    const wrong = listToolProblem(m, `setting "${name}"`, setting.optionsFrom);
    if (wrong) problems.push(wrong);
  }
  if (!layout) return problems;
  const placed = new Map<string, number>();
  for (const group of layout) {
    for (const item of group.items) {
      if (item.kind === 'tool') {
        problems.push(...toolNamed(m, own, `settings group "${group.title}"`, item.tool));
        continue;
      }
      if (item.actions) {
        for (const action of item.actions) {
          problems.push(...toolNamed(m, own, `settings group "${group.title}"`, action.tool));
        }
        const setting = schema.properties[item.property];
        if (setting?.type === 'array' || (setting?.type === 'string' && setting.multiline)) {
          problems.push(`the setting "${item.property}" fills its row and takes no "actions"`);
        }
      }
      if (item.when && !names.includes(item.when.property)) {
        problems.push(
          `settings group "${group.title}" shows "${item.property}" by "${item.when.property}", which is not a setting`,
        );
      }
      if (!names.includes(item.property)) {
        problems.push(
          `settings group "${group.title}" names "${item.property}", which is not a setting`,
        );
      } else {
        placed.set(item.property, (placed.get(item.property) ?? 0) + 1);
      }
    }
  }
  for (const name of names) {
    const count = placed.get(name) ?? 0;
    if (count === 0) problems.push(`the setting "${name}" sits in no group of "settings.layout"`);
    if (count > 1) {
      problems.push(`the setting "${name}" sits in more than one group of "settings.layout"`);
    }
  }
  return problems;
}

/** The loopback ports of the model programs on a computer that the
 *  platform sends a person's prompts to, the Server's with its token, by
 *  the program's name: no app listens on one. */
const PROVIDER_PORTS: ReadonlyMap<number, string> = new Map([
  [7283, 'the Hearthscale Server'],
  [11434, 'Ollama'],
  [1234, 'LM Studio'],
]);

function networkChecks(m: Manifest): string[] {
  const network = m.environment?.network ?? [];
  const problems = twice(network, '"environment.network"');
  if (network.includes('*') && network.length > 1) {
    problems.push('"environment.network" names "*", which covers every host, beside other hosts');
  }
  const listen = (m.environment?.listen ?? []).map(String);
  problems.push(...twice(listen, '"environment.listen"'));
  for (const port of m.environment?.listen ?? []) {
    const program = PROVIDER_PORTS.get(port);
    if (program) problems.push(`"environment.listen" names port ${port}, where ${program} serves`);
  }
  if (listen.length > 0 && m.environment?.lifetime !== 'service') {
    problems.push('"environment.listen" needs "lifetime": "service"');
  }
  return problems;
}

/** The checks of `mcp` entries, made here so that a refusal names the
 *  entry's own fault rather than the shapes it fits neither of. */
function mcpChecks(m: Manifest): string[] {
  const problems: string[] = [];
  for (const server of m.mcp ?? []) {
    if ('url' in server) {
      if (!reachableUrl(server.url)) {
        problems.push(
          `"mcp" names ${server.url}, which is not an https: address, nor an http: address on this computer`,
        );
      }
      const oauth = server.oauth;
      if (oauth) {
        if (!oauth.clientId.trim()) {
          problems.push(`"mcp" entry ${server.url} names an empty "oauth.clientId"`);
        }
        const { authorization, token, device } = oauth.endpoints;
        if (authorization === undefined && device === undefined) {
          problems.push(
            `"mcp" entry ${server.url} names neither "oauth.endpoints.authorization" nor "oauth.endpoints.device"`,
          );
        }
        for (const endpoint of [authorization, token, device]) {
          if (endpoint === undefined) continue;
          if (!reachableUrl(endpoint)) {
            problems.push(
              `"mcp" entry ${server.url} names the endpoint ${endpoint}, which is not an https: address, nor an http: address on this computer`,
            );
          }
        }
        if ((oauth.scopes ?? []).some((scope) => !scope || /\s/.test(scope))) {
          problems.push(`"mcp" entry ${server.url} names a scope that is empty or holds a space`);
        }
      }
      continue;
    }
    if (!insidePackage(server.entry) || !/\.(c?js|mjs)$/.test(server.entry)) {
      problems.push(`"mcp" names ${server.entry}, which is not a JavaScript file in the package`);
    }
    if (server.env?.length === 0) problems.push(`"mcp" entry ${server.entry} names no "env"`);
    for (const name of server.env ?? []) {
      if (!ENV_NAME_PATTERN.test(name)) {
        problems.push(
          `"mcp" entry ${server.entry} names "${name}", which is not an environment variable`,
        );
      }
    }
  }
  const keys = (m.mcp ?? []).map((server) => ('url' in server ? server.url : server.entry));
  return [...problems, ...twice(keys, '"mcp"')];
}

/** Whether an OAuth scope is empty or holds a space. */
const badScope = (scope: string) => !scope || /\s/.test(scope);

/** The problems of the accounts an app uses and of the kinds of account a
 *  package adds: a kind Hearthscale names taken again, an id outside the
 *  package's own, one that reaches every host, an OAuth kind without its
 *  sign-in, a filled-in kind with no field the person must fill that names
 *  the account. */
function accountChecks(m: Manifest): string[] {
  const problems: string[] = [];
  for (const need of m.accounts ?? []) {
    const at = `"accounts" entry ${need.provider}`;
    if (!need.purpose.trim()) problems.push(`${at} names an empty "purpose"`);
    if ((need.scopes ?? []).some(badScope)) {
      problems.push(`${at} names a scope that is empty or holds a space`);
    }
  }
  problems.push(
    ...twice(
      m.accounts?.map((n) => n.provider),
      '"accounts"',
    ),
  );
  for (const provider of m.providers ?? []) {
    const at = `"providers" entry ${provider.id}`;
    if (Object.hasOwn(PLATFORM_NAMES.accountProviders, provider.id)) {
      problems.push(`${at} takes the id of a kind of account Hearthscale names`);
    }
    if (provider.id !== m.id && !provider.id.startsWith(`${m.id}-`)) {
      problems.push(`${at} is neither the package's id nor an id that starts with "${m.id}-"`);
    }
    if (provider.hosts.includes('*')) {
      problems.push(`${at} names "*" in "hosts", which covers every host`);
    }
    if (provider.kind === 'oauth') {
      if (provider.fields) problems.push(`${at} signs in with OAuth and names "fields"`);
      const oauth = provider.oauth;
      if (!oauth) {
        problems.push(`${at} signs in with OAuth and names no "oauth"`);
        continue;
      }
      if (!oauth.clientId.trim()) problems.push(`${at} names an empty "oauth.clientId"`);
      for (const endpoint of [
        oauth.issuer,
        oauth.authorization,
        oauth.token,
        oauth.revocation,
        oauth.userinfo,
      ]) {
        if (endpoint !== undefined && !reachableUrl(endpoint)) {
          problems.push(
            `${at} names ${endpoint}, which is not an https: address, nor an http: address on this computer`,
          );
        }
      }
      if (oauth.scopes.some(badScope)) {
        problems.push(`${at} names a scope that is empty or holds a space`);
      }
      continue;
    }
    if (provider.oauth) problems.push(`${at} is filled in and names "oauth"`);
    const fields = provider.fields ?? [];
    const first = fields.find((f) => f.kind === 'text');
    if (!first || first.optional) {
      problems.push(
        `${at} names no "text" field first that the person must fill, which names the account`,
      );
    }
    problems.push(
      ...twice(
        fields.map((f) => f.name),
        `${at} "fields"`,
      ),
    );
  }
  problems.push(
    ...twice(
      m.providers?.map((p) => p.id),
      '"providers"',
    ),
  );
  return problems;
}

/** Parses and validates a manifest object; throws with every problem it
 *  finds, so a developer fixes them in one pass. */
export function parseManifest(value: unknown): Manifest {
  const manifest = parsed(manifestSchema, 'app.json', value);
  const problems = crossChecks(manifest);
  if (problems.length > 0) throw new Error(`app.json: ${problems.join('; ')}`);
  return manifest;
}

/** The fields a connector's `app.json` holds beside `mcp`: the ones that
 *  name and list the package, and the environment its bundled server runs
 *  in. */
const CONNECTOR_FIELDS = new Set<string>([
  '$schema',
  'id',
  'name',
  'version',
  'api',
  'description',
  'icon',
  'license',
  'categories',
  'payment',
  'author',
  'environment',
  'mcp',
]);

/** What an `app.json` makes: an app, which has a surface placed in the
 *  rail or a tab; a connector, which holds MCP servers and nothing else;
 *  every other package is a headless app, whose tools, skills, agents and
 *  the views it draws under its tool results serve other apps, and which
 *  may work on its own from its triggers. A theme has a manifest of its
 *  own. */
export function manifestKind(manifest: Manifest): ManifestKind {
  const shown = (manifest.surfaces ?? []).some((s) =>
    s.placements.some((p) => p === 'rail' || p === 'tab'),
  );
  if (shown) return 'app';
  const held = Object.entries(manifest).flatMap(([key, value]) =>
    value === undefined ? [] : [key],
  );
  return manifest.mcp !== undefined && held.every((key) => CONNECTOR_FIELDS.has(key))
    ? 'connector'
    : 'headless';
}

/** The MCP server a connector brings: a connector is one server, which
 *  the person attaches to apps. Throws for a connector that names more. */
export function connectorServer(manifest: Manifest): McpServerDeclaration {
  const servers = manifest.mcp ?? [];
  if (servers.length !== 1) {
    throw new Error(
      `app.json: a connector brings one MCP server, and "mcp" names ${servers.length}`,
    );
  }
  return servers[0]!;
}

/** The Node built-ins a bundled MCP server loads, each the platform's own
 *  confined version, by its bare name or with `node:`. */
export const SERVER_BUILTINS = ['process', 'buffer', 'path', 'os', 'crypto', 'fs', 'fs/promises'];

/** The names each module of `SERVER_BUILTINS` exports to a bundled MCP
 *  server beside its default export, as the platform's runtime gives them
 *  (`OFFERED` in `apps/platform/jshost/src/servers/modules.rs`): an import
 *  of any other name fails when the module links. */
const SERVER_EXPORTS: Record<string, readonly string[]> = {
  process: [
    'env',
    'argv',
    'platform',
    'exitCode',
    'stdin',
    'stdout',
    'stderr',
    'cwd',
    'exit',
    'nextTick',
  ],
  buffer: ['Buffer'],
  path: [
    'sep',
    'delimiter',
    'resolve',
    'normalize',
    'isAbsolute',
    'join',
    'relative',
    'toNamespacedPath',
    'dirname',
    'basename',
    'extname',
    'format',
    'parse',
    'posix',
    'win32',
  ],
  os: ['homedir'],
  crypto: ['createHash'],
  fs: [
    'constants',
    'promises',
    'readFileSync',
    'writeFileSync',
    'appendFileSync',
    'mkdirSync',
    'renameSync',
    'rmSync',
    'unlinkSync',
    'rmdirSync',
    'statSync',
    'lstatSync',
    'readdirSync',
    'accessSync',
    'existsSync',
  ],
  'fs/promises': [
    'constants',
    'readFile',
    'writeFile',
    'appendFile',
    'mkdir',
    'rename',
    'rm',
    'unlink',
    'rmdir',
    'stat',
    'lstat',
    'readdir',
    'access',
    'open',
  ],
};

/** The runtime's words for a name an import takes from a module of
 *  `SERVER_BUILTINS` that the module does not give, or null when it gives
 *  it. */
export function serverExportRefusal(specifier: string, taken: string): string | null {
  const name = specifier.startsWith('node:') ? specifier.slice('node:'.length) : specifier;
  if (taken === 'default' || SERVER_EXPORTS[name]?.includes(taken)) return null;
  return `The requested module '${specifier}' does not provide an export named '${taken}'`;
}

/** Node's built-in modules, as a bare specifier names them. */
const NODE_BUILTINS = new Set([
  'assert',
  'assert/strict',
  'async_hooks',
  'buffer',
  'child_process',
  'cluster',
  'console',
  'constants',
  'crypto',
  'dgram',
  'diagnostics_channel',
  'dns',
  'dns/promises',
  'domain',
  'events',
  'fs',
  'fs/promises',
  'http',
  'http2',
  'https',
  'inspector',
  'inspector/promises',
  'module',
  'net',
  'os',
  'path',
  'path/posix',
  'path/win32',
  'perf_hooks',
  'process',
  'punycode',
  'querystring',
  'readline',
  'readline/promises',
  'repl',
  'stream',
  'stream/consumers',
  'stream/promises',
  'stream/web',
  'string_decoder',
  'sys',
  'timers',
  'timers/promises',
  'tls',
  'trace_events',
  'tty',
  'url',
  'util',
  'util/types',
  'v8',
  'vm',
  'wasi',
  'worker_threads',
  'zlib',
]);

/** The Node built-in an import of a bundled MCP server names, as the
 *  platform's runtime reads the specifier: `node:` with any name, or a
 *  bare name of Node's; null for any other specifier. `refusal` holds the
 *  runtime's words for a built-in outside `SERVER_BUILTINS`. */
export function serverBuiltin(specifier: string): { refusal: string | null } | null {
  const name = specifier.startsWith('node:')
    ? specifier.slice('node:'.length)
    : NODE_BUILTINS.has(specifier)
      ? specifier
      : null;
  if (name === null) return null;
  return {
    refusal: SERVER_BUILTINS.includes(name)
      ? null
      : `a bundled MCP server cannot load node:${name}`,
  };
}

/** The files of one package: every path inside it with forward slashes,
 *  and a reader for one file's bytes, so a check that needs names alone
 *  reads nothing. */
export interface PackageFiles {
  names: string[];
  read(name: string): Promise<Uint8Array>;
}

/** The problems between a manifest and the files beside it, which the
 *  packer, the scan and the installer all check: a backend half needs an
 *  environment, an environment needs a backend half or a view whose hosts
 *  it names, and every file the manifest names exists. */
export function packageProblems(manifest: Manifest, files: PackageFiles): string[] {
  const problems: string[] = [];
  const names = new Set(files.names);
  const has = (path: string) => names.has(path);
  const backend = has('backend.js');
  const surfaces = manifest.surfaces ?? [];
  const packagedViews = surfaces.flatMap((s) =>
    s.kind === 'view' && !UI_RESOURCE_PATTERN.test(s.entry) ? [s] : [],
  );
  const bundled = (manifest.mcp ?? []).flatMap((server) => ('entry' in server ? [server] : []));
  const runs =
    backend ||
    packagedViews.length > 0 ||
    bundled.length > 0 ||
    surfaces.some((s) => s.kind === 'web');
  if (runs && manifest.environment === undefined) {
    problems.push(
      'the package has backend.js, views, web surfaces or bundled MCP servers, so the manifest needs an "environment"',
    );
  }
  const views = surfaces.some((s) => s.kind === 'view');
  if (!runs && !views && manifest.environment !== undefined) {
    problems.push(
      'the manifest declares an "environment" and the package has no backend.js, views, web surfaces or bundled MCP servers',
    );
  }
  if ((manifest.tools?.length ?? 0) > 0 && !backend) {
    problems.push(
      'the manifest declares "tools" and the package has no backend.js to implement them',
    );
  }
  if ((manifest.triggers?.length ?? 0) > 0 && !backend) {
    problems.push('the manifest declares "triggers" and the package has no backend.js to start');
  }
  const agents: [string, AgentDefinition][] = [];
  if (manifest.agent) agents.push(['agent', manifest.agent]);
  for (const [name, block] of Object.entries(manifest.agents ?? {})) {
    agents.push([`agents.${name}`, block]);
  }
  for (const [where, block] of agents) {
    for (const file of block.prompt ?? []) {
      if (!has(file)) problems.push(`"${where}.prompt" names ${file}, which is not in the package`);
    }
    for (const folder of block.skills ?? []) {
      if (!skillFiles(files, folder).length) {
        problems.push(`"${where}.skills" names ${folder}, which holds no SKILL.md`);
      }
    }
  }
  for (const folder of manifest.capabilities?.skills ?? []) {
    if (!skillFiles(files, folder).length) {
      problems.push(`"capabilities.skills" names ${folder}, which holds no SKILL.md`);
    }
  }
  for (const surface of packagedViews) {
    if (!has(surface.entry)) {
      problems.push(`surface "${surface.id}" names ${surface.entry}, which is not in the package`);
    }
  }
  for (const server of bundled) {
    if (!has(server.entry)) {
      problems.push(`"mcp" names ${server.entry}, which is not in the package`);
    }
  }
  const icons: [string, Schemed][] = [];
  if (manifest.icon !== undefined) icons.push(['"icon"', manifest.icon]);
  for (const surface of surfaces) {
    if (surface.icon !== undefined) icons.push([`surface "${surface.id}" icon`, surface.icon]);
  }
  for (const [where, icon] of icons) {
    const { light, dark } = perScheme(icon);
    for (const name of new Set([light, dark])) {
      if (!has(name)) problems.push(`${where} names ${name}, which is not in the package`);
    }
  }
  for (const card of manifest.onboarding?.cards ?? []) {
    if (card.image !== undefined && !has(card.image)) {
      problems.push(
        `the onboarding card "${card.title}" names ${card.image}, which is not in the package`,
      );
    }
  }
  return problems;
}

/** Every `SKILL.md` under a folder, sorted by path. */
function skillFiles(files: PackageFiles, folder: string): string[] {
  const prefix = folder.endsWith('/') ? folder : `${folder}/`;
  return files.names.filter((path) => path.startsWith(prefix) && path.endsWith('/SKILL.md')).sort();
}

/** SHA-256 over the offered skill files, each as `path\0bytes`, sorted by
 *  path, as lowercase hex. */
async function skillsHash(files: PackageFiles, folders: string[]): Promise<string> {
  const paths = [...new Set(folders.flatMap((folder) => skillFiles(files, folder)))].sort();
  const parts: Uint8Array[] = [];
  const encoder = new TextEncoder();
  for (const path of paths) {
    parts.push(encoder.encode(`${path}\0`), await files.read(path));
  }
  const total = parts.reduce((n, part) => n + part.length, 0);
  const joined = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
  }
  const digest = await crypto.subtle.digest('SHA-256', joined);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The flags of a model requirement, comma-separated, present only when set. */
function modelFact(model: AgentDefinition['model']): string {
  const flags = [model.tools && 'tools', model.vision && 'vision'].filter(Boolean);
  return `model:${model.kind}${flags.length ? `:${flags.join(',')}` : ''}`;
}

/** The facts of one agent block, each under the given prefix. */
function agentFacts(prefix: string, block: AgentDefinition): string[] {
  const facts = [`${prefix}${modelFact(block.model)}`];
  for (const root of block.roots ?? []) facts.push(`${prefix}root:${root}`);
  for (const name of block.tools ?? []) {
    if (namedCoreTools.has(name)) facts.push(`${prefix}tool:core:${name}`);
  }
  return facts;
}

/**
 * The consent facts: the strings the store words for the person and the
 * installer compares byte for byte with the listing, `<kind>:<value>` with
 * flags comma-separated and present only when set, sorted. A subset change
 * in facts applies at once; an addition needs the person's review.
 */
export async function consentFacts(manifest: Manifest, files: PackageFiles): Promise<string[]> {
  const facts = declaredFacts(manifest);
  const skills = manifest.capabilities?.skills ?? [];
  if (skills.length === 0) return facts;
  const offered = `capability:skills:${await skillsHash(files, skills)}`;
  return facts.map((fact) => (fact === 'capability:skills' ? offered : fact)).sort();
}

/** The consent facts the manifest states by itself, sorted. Offered
 *  skills are the bare fact `capability:skills`, which `consentFacts`
 *  names by the hash of the package's skill files. */
export function declaredFacts(manifest: Manifest): string[] {
  const facts: string[] = [];
  if (manifest.environment) {
    facts.push(`environment:${manifest.environment.kind}`);
    for (const host of manifest.environment.network ?? []) facts.push(`network:${host}`);
    for (const port of manifest.environment.listen ?? []) facts.push(`listen:${port}`);
    if (manifest.environment.lifetime) facts.push(`lifetime:${manifest.environment.lifetime}`);
  }
  for (const u of manifest.uses ?? []) facts.push(`uses:${u}`);
  if (manifest.agent) facts.push(...agentFacts('', manifest.agent));
  for (const [name, block] of Object.entries(manifest.agents ?? {})) {
    facts.push(...agentFacts(`agent:${name}:`, block));
  }
  for (const [kind, need] of Object.entries(manifest.models ?? {})) {
    const flags = [...(need.required ? ['required'] : []), ...(need.tasks ?? [])];
    facts.push(`models:${kind}${flags.length ? `:${flags.join(',')}` : ''}`);
  }
  for (const tool of manifest.tools ?? []) facts.push(toolFact(tool));
  for (const name of manifest.capabilities?.tools ?? []) facts.push(`capability:tool:${name}`);
  if ((manifest.capabilities?.skills ?? []).length > 0) facts.push('capability:skills');
  for (const event of manifest.capabilities?.events ?? []) {
    facts.push(`capability:event:${event.name}`);
  }
  for (const id of manifest.recommends ?? []) facts.push(`recommends:${id}`);
  for (const format of manifest.formats ?? []) {
    for (const extension of format.extensions) facts.push(`format:${extension}`);
  }
  for (const ask of manifest.asks ?? []) facts.push(`ask:${ask.kind}`);
  for (const trigger of manifest.triggers ?? []) facts.push(triggerFact(trigger));
  for (const permission of manifest.permissions ?? []) facts.push(permissionFact(permission));
  for (const server of manifest.mcp ?? []) {
    if (!('url' in server)) continue;
    facts.push(`mcp:${server.url}`);
    const endpoints = server.oauth?.endpoints;
    if (endpoints) {
      for (const endpoint of [endpoints.authorization, endpoints.device, endpoints.token]) {
        if (endpoint) facts.push(`mcp-sign-in:${endpoint}`);
      }
    }
  }
  if (manifest.mentions) facts.push(mentionsFact(manifest.mentions.tool));
  for (const need of manifest.accounts ?? []) facts.push(`account:${need.provider}`);
  for (const provider of manifest.providers ?? []) {
    facts.push(`provider:${provider.id}`);
    for (const host of provider.hosts) facts.push(`provider-host:${provider.id}:${host}`);
    const oauth = provider.oauth;
    if (oauth) {
      for (const endpoint of [oauth.authorization, oauth.token, oauth.revocation, oauth.userinfo]) {
        if (endpoint) facts.push(`provider-sign-in:${provider.id}:${endpoint}`);
      }
    }
  }
  return facts.sort();
}

/** The consent fact of one trigger: its kind, and what it hears, each
 *  list comma-separated in the manifest's order. */
function triggerFact(trigger: NonNullable<Manifest['triggers']>[number]): string {
  switch (trigger.kind) {
    case 'hotkey':
      return `trigger:hotkey:${trigger.keys ?? '-'}${trigger.hold === true ? ':hold' : ''}${trigger.armed === false ? ':armed' : ''}`;
    case 'tray':
      return `trigger:tray:${trigger.title}`;
    case 'inbound':
    case 'time':
    case 'folder':
      return `trigger:${trigger.kind}`;
    case 'device-in-use':
      return `trigger:device-in-use:${trigger.devices.join(',')}`;
    case 'program':
      return `trigger:program:${trigger.events.join(',')}:${trigger.programs?.join(',') ?? '*'}`;
    case 'device':
      return `trigger:device:${trigger.filters.map(filterWords).join(',')}`;
    case 'system':
      return `trigger:system:${trigger.events.join(',')}`;
    case 'event':
      return `trigger:event:${trigger.app}:${trigger.event}`;
  }
}

/** The consent fact of one declared tool: its name, and its flags where
 *  set. With it accepted, a tool that only the app's own views may call
 *  runs on a click inside such a view at every level. */
function toolFact(tool: ToolDeclaration): string {
  const flags = [tool.mutating && 'mutating', tool.outbound && 'outbound'].filter(Boolean);
  return `tool:${tool.name}${flags.length ? `:${flags.join(',')}` : ''}`;
}

/** The consent fact of an app's `@` search by its tool: with it accepted,
 *  the search the person starts by typing `@` runs at every level. */
function mentionsFact(tool: string): string {
  return `mentions:${tool}`;
}
