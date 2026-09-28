/**
 * The app manifest, `app.json` at a package root: one strict parser shared
 * by the daemon, the CLI, the Marketplace's scan and the store, the
 * derived package kind, the package-level checks, and the consent facts an
 * enable card shows and an installer compares with the listing.
 *
 * Every field beyond the five required ones is absent by default, and
 * absence means "none", never a substitute value. Unknown fields are
 * refused. The file stays free of Node imports: browser renderers import
 * it for the shapes.
 */
import { z } from 'zod';
import { schemaError } from './schemas.ts';

/** The major of the app manifest format. */
export const MANIFEST_API = 4;

/** An app id, a connector id: lowercase kebab-case, never an underscore,
 *  because the model-visible tool name `<id>_<tool>` splits at the first
 *  underscore. */
export const APP_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/** A tool name may keep an underscore: third-party MCP tool names use it. */
const TOOL_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

const AGENT_NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

/** A host the core's relay may reach for an app, with an optional port. */
const NETWORK_HOST_PATTERN =
  /^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$/;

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
] as const;

export type CoreToolName = (typeof CORE_TOOL_NAMES)[number];

/** The core tools an agent gets another way, never by naming them, with
 *  that way. */
const GIVEN_CORE_TOOLS: Readonly<Record<string, string>> = {
  finish: 'declaring "result"',
  memory: 'naming "memory" in "roots"',
};

/** The kinds a model card answers on. */
export const MODEL_KINDS = [
  'chat',
  'embedding',
  'image',
  'music',
  'speech',
  'transcription',
] as const;

export type ModelKind = (typeof MODEL_KINDS)[number];

/** The roles a card is chosen for: every kind, and `utility`, the card the
 *  core's own work runs on. */
export const ROLE_KINDS = [...MODEL_KINDS, 'utility'] as const;

/** The well-known roots an agent may name; a project adds `project` on
 *  its own. */
const AGENT_ROOTS = ['home', 'workspace', 'memory'] as const;

export type AgentRoot = (typeof AGENT_ROOTS)[number];

/** The backend namespaces `uses` may name. Naming a core tool implies its
 *  namespace, so this list holds only what a backend calls directly. */
const USES = [
  'sessions',
  'sessions.create',
  'secrets',
  'notifications',
  'readers',
  'roots',
  'exec',
  'catalogue',
  'oauth',
  'surface',
] as const;

export type Uses = (typeof USES)[number];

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

export type ChatIconRole = (typeof CHAT_ICON_NAMES)[number];

/** What an app or a plugin is for: one to three per listing, from this
 *  list and no other. */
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
} as const;

export type Category = keyof typeof CATEGORIES;

export const CATEGORY_NAMES = Object.keys(CATEGORIES) as [Category, ...Category[]];

/** What a listing discloses about money, never a price: nothing is paid,
 *  something behind it is, or the whole of it is. */
const PAYMENT_KINDS = ['free', 'optional', 'paid'] as const;

export type PaymentKind = (typeof PAYMENT_KINDS)[number];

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

/** One picture for both colour schemes, or one per scheme. */
export type Schemed = string | { light: string; dark: string };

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

/** A relative path inside the package, forward slashes, never leaving it. */
const packagePath = z
  .string()
  .min(1)
  .refine((p) => !p.startsWith('/') && !/^[a-zA-Z]:/.test(p) && !p.split('/').includes('..'), {
    message: 'must be a relative path inside the package',
  });

/** A JSON Schema object as a tool declares its input or output. */
const jsonSchema = z.record(z.string(), z.unknown());

const modelSchema = z.strictObject({
  kind: z.enum(MODEL_KINDS),
  tools: z.boolean().optional(),
  vision: z.boolean().optional(),
  /** Models the author knows the agent runs well on, as a catalogue spells
   *  them; a preference in the pick, never a requirement. */
  recommend: z.array(z.string().min(1)).optional(),
  sampling: z
    .strictObject({
      temperature: z.number().min(0).max(2).optional(),
      topP: z.number().min(0).max(1).optional(),
      maxTokens: z.number().int().positive().optional(),
    })
    .optional(),
  reasoning: z.enum(['none', 'auto', 'high']).optional(),
});

const budgetSchema = z.strictObject({
  tokens: z.number().int().positive().optional(),
  rounds: z.number().int().positive().optional(),
});

const agentSchema = z.strictObject({
  name: z.string().min(1),
  description: z.string().min(1).max(300).optional(),
  model: modelSchema,
  prompt: z.array(packagePath).optional(),
  compaction: z.strictObject({ focus: z.string().min(1).max(2000) }).optional(),
  skills: z.array(packagePath).optional(),
  tools: z.array(z.string().regex(TOOL_NAME_PATTERN)).optional(),
  roots: z.array(z.enum(AGENT_ROOTS)).optional(),
  budget: budgetSchema.optional(),
  projects: z.boolean().optional(),
  /** The result a session of this agent answers through `finish`, when a
   *  helper's parent or an app started it: an object schema. */
  result: jsonSchema.optional(),
});

const toolSchema = z.strictObject({
  name: z.string().regex(TOOL_NAME_PATTERN),
  title: z.string().min(1),
  description: z.string().min(1),
  input: jsonSchema,
  output: jsonSchema.optional(),
  mutating: z.boolean(),
  outbound: z.boolean(),
  timeoutMs: z.number().int().positive().optional(),
  view: z.string().min(1).optional(),
  icon: z.enum(CHAT_ICON_NAMES).optional(),
});

const VIEW_SIZES = ['inline', 'panel', 'fullscreen'] as const;

export type ViewSize = (typeof VIEW_SIZES)[number];

const viewSchema = z.strictObject({
  id: z.string().regex(APP_ID_PATTERN),
  title: z.string().min(1),
  entry: packagePath,
  sizes: z.array(z.enum(VIEW_SIZES)).min(1),
});

const onboardingCardSchema = z.strictObject({
  title: z.string().min(1),
  text: z.string().optional(),
  image: servedPicture.optional(),
  rows: z
    .array(z.strictObject({ icon: z.enum(CHAT_ICON_NAMES), title: z.string(), text: z.string() }))
    .optional(),
  /** A model this computer's engine can pull, by the id its device row
   *  gives it. */
  download: z.string().optional(),
});

export const manifestSchema = z.strictObject({
  /** The address of this schema, for an editor's completion; nothing in
   *  Hearthscale reads it. */
  $schema: z.string().optional(),
  id: z.string().regex(APP_ID_PATTERN, 'must be lowercase kebab-case without an underscore'),
  name: z.string().min(1),
  /** Semver, shown and never interpreted. */
  version: z.string().min(1),
  api: z.literal(MANIFEST_API, {
    error: `must be ${MANIFEST_API}; an app built for an earlier api is refused and has to be rebuilt`,
  }),
  description: z.string().min(1),
  icon: schemedSchema.optional(),
  license: z.string().min(1).optional(),
  categories: categoriesSchema.optional(),
  payment: paymentSchema.optional(),
  author: z.string().min(1).optional(),
  environment: z
    .strictObject({
      kind: z.enum(['process', 'vm']),
      network: z.array(z.string().regex(NETWORK_HOST_PATTERN, 'is not a host[:port]')).optional(),
      lifetime: z.literal('service').optional(),
    })
    .optional(),
  agent: agentSchema.optional(),
  agents: z.record(z.string().regex(AGENT_NAME_PATTERN), agentSchema).optional(),
  models: z
    .partialRecord(
      z.enum(MODEL_KINDS),
      z.strictObject({
        required: z.boolean(),
        recommend: z.array(z.string().min(1)).optional(),
      }),
    )
    .optional(),
  tools: z.array(toolSchema).optional(),
  capabilities: z
    .strictObject({
      tools: z.array(z.string().regex(TOOL_NAME_PATTERN)).optional(),
      views: z.array(viewSchema).optional(),
      skills: z.array(packagePath).optional(),
    })
    .optional(),
  contributes: z
    .strictObject({
      main: z.strictObject({ kind: z.enum(['chat', 'own']), title: z.string().min(1) }).optional(),
      panels: z
        .array(
          z.strictObject({
            id: z.string().regex(APP_ID_PATTERN),
            title: z.string().min(1),
            icon: servedPicture.optional(),
            instances: z.enum(['one', 'many']).optional(),
          }),
        )
        .optional(),
      corePanels: z.array(z.enum(['browser', 'files', 'diff', 'terminal'])).optional(),
      asks: z
        .array(z.strictObject({ kind: z.string().regex(APP_ID_PATTERN), title: z.string().min(1) }))
        .optional(),
      formats: z
        .array(
          z.strictObject({
            id: z.string().regex(APP_ID_PATTERN),
            extensions: z.array(z.string().regex(/^\.[a-z0-9]+$/)).min(1),
          }),
        )
        .optional(),
    })
    .optional(),
  uses: z.array(z.enum(USES)).optional(),
  recommends: z.array(z.string().regex(APP_ID_PATTERN)).optional(),
  onboarding: z
    .strictObject({
      version: z.number().int().positive(),
      cards: z.array(onboardingCardSchema).min(1),
    })
    .optional(),
});

export type Manifest = z.infer<typeof manifestSchema>;
export type AgentDefinition = z.infer<typeof agentSchema>;
export type ToolDeclaration = z.infer<typeof toolSchema>;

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
  const views = new Set<string>();
  for (const view of m.capabilities?.views ?? []) {
    if (views.has(view.id)) problems.push(`view "${view.id}" is declared twice`);
    views.add(view.id);
  }
  for (const tool of m.tools ?? []) {
    if (tool.view !== undefined && !views.has(tool.view)) {
      problems.push(`tool "${tool.name}" names the view "${tool.view}", which is not declared`);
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
  for (const name of m.capabilities?.tools ?? []) {
    if (!own.has(name))
      problems.push(`"capabilities.tools" offers "${name}", which is not declared`);
    if (coreNames.has(`${m.id}_${name}`)) {
      problems.push(
        `"capabilities.tools" offers "${name}", whose name ${m.id}_${name} is a core tool's`,
      );
    }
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
  return problems;
}

/** `connector.json`: what a stdio connector's folder declares. The
 *  entry is a JavaScript file the platform runs on its own Node; the
 *  endpoints are the only hosts its environment reaches; `env` names
 *  the secrets the person supplies, one environment variable each. */
const connectorManifestSchema = z.strictObject({
  id: z.string().regex(APP_ID_PATTERN),
  name: z.string().min(1),
  description: z.string().min(1),
  version: z.string().min(1),
  entry: packagePath.refine((p) => /\.(c?js|mjs)$/.test(p), 'is a JavaScript file'),
  endpoints: z.array(z.string().regex(NETWORK_HOST_PATTERN, 'is not a host[:port]')).optional(),
  env: z.array(z.string().regex(/^[A-Z][A-Z0-9_]*$/)).optional(),
  homepage: z.string().url().optional(),
  license: z.string().min(1).optional(),
  icon: schemedSchema.optional(),
});

export type ConnectorManifest = z.infer<typeof connectorManifestSchema>;

export function parseConnectorManifest(value: unknown): ConnectorManifest {
  return parsed(connectorManifestSchema, 'connector.json', value);
}

/** Parses and validates a manifest object; throws with every problem it
 *  finds, so a developer fixes them in one pass. */
export function parseManifest(value: unknown): Manifest {
  const manifest = parsed(manifestSchema, 'app.json', value);
  const problems = crossChecks(manifest);
  if (problems.length > 0) throw new Error(`app.json: ${problems.join('; ')}`);
  return manifest;
}

/** A plugin is a package with no window of its own. */
export function isPlugin(manifest: Manifest): boolean {
  return manifest.contributes?.main === undefined;
}

/** The files of one package: every path inside it with forward slashes,
 *  and a reader for one file's bytes, so a check that needs names alone
 *  reads nothing. */
export interface PackageFiles {
  names: string[];
  read(name: string): Promise<Uint8Array>;
}

/** Package files over bytes already in memory, as an unzip answers them. */
export function packageFilesOf(map: Record<string, Uint8Array>): PackageFiles {
  return {
    names: Object.keys(map),
    read: async (name) => {
      const bytes = map[name];
      if (!bytes) throw new Error(`the package holds no ${name}`);
      return bytes;
    },
  };
}

/** The problems between a manifest and the files beside it, which the
 *  packer, the scan and the installer all check: a backend half needs an
 *  environment and vice versa, and every file the manifest names exists. */
export function packageProblems(manifest: Manifest, files: PackageFiles): string[] {
  const problems: string[] = [];
  const names = new Set(files.names);
  const has = (path: string) => names.has(path);
  const backend = has('backend.js');
  const views = manifest.capabilities?.views ?? [];
  if ((backend || views.length > 0) && manifest.environment === undefined) {
    problems.push('the package has backend.js or views, so the manifest needs an "environment"');
  }
  if (!backend && views.length === 0 && manifest.environment !== undefined) {
    problems.push(
      'the manifest declares an "environment" and the package has no backend.js and no views',
    );
  }
  if ((manifest.tools?.length ?? 0) > 0 && !backend) {
    problems.push(
      'the manifest declares "tools" and the package has no backend.js to implement them',
    );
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
  for (const view of views) {
    if (!has(view.entry))
      problems.push(`view "${view.id}" names ${view.entry}, which is not in the package`);
  }
  if (manifest.icon !== undefined) {
    const { light, dark } = perScheme(manifest.icon);
    for (const name of new Set([light, dark])) {
      if (!has(name)) problems.push(`"icon" names ${name}, which is not in the package`);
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
    if (manifest.environment.lifetime) facts.push(`lifetime:${manifest.environment.lifetime}`);
  }
  for (const u of manifest.uses ?? []) facts.push(`uses:${u}`);
  if (manifest.agent) facts.push(...agentFacts('', manifest.agent));
  for (const [name, block] of Object.entries(manifest.agents ?? {})) {
    facts.push(...agentFacts(`agent:${name}:`, block));
  }
  for (const [kind, need] of Object.entries(manifest.models ?? {})) {
    facts.push(`models:${kind}${need.required ? ':required' : ''}`);
  }
  for (const tool of manifest.tools ?? []) {
    const flags = [tool.mutating && 'mutating', tool.outbound && 'outbound'].filter(Boolean);
    facts.push(`tool:${tool.name}${flags.length ? `:${flags.join(',')}` : ''}`);
  }
  for (const name of manifest.capabilities?.tools ?? []) facts.push(`capability:tool:${name}`);
  for (const view of manifest.capabilities?.views ?? []) facts.push(`capability:view:${view.id}`);
  if ((manifest.capabilities?.skills ?? []).length > 0) facts.push('capability:skills');
  for (const id of manifest.recommends ?? []) facts.push(`recommends:${id}`);
  for (const format of manifest.contributes?.formats ?? []) {
    for (const extension of format.extensions) facts.push(`format:${extension}`);
  }
  for (const ask of manifest.contributes?.asks ?? []) facts.push(`ask:${ask.kind}`);
  return facts.sort();
}
