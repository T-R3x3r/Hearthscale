/**
 * The runtimes a person brings and the endpoints they key: what each
 * publishes about its models becomes cards, and nothing is invented for
 * it. Ollama and LM Studio are found where their own settings say they
 * serve, with a short deadline and no scan: any HTTP answer means the
 * server runs, a refused connection means it does not, and their install
 * says whether they are on this computer at all. An OpenAI-compatible
 * endpoint lists ids and nothing else, so its window and capabilities are
 * what the person entered on the record.
 */
import { constants } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import type { ModelCard, ProviderKind } from '@hearthscale/contract';
import { ModelError, send, type Endpoint } from './openai.ts';

/** How long a well-known port has to answer before the runtime behind it
 *  counts as absent. */
const DISCOVERY_DEADLINE_MS = 500;

/** How long a provider with no event stream has to answer its model list
 *  before the row reads as unreachable. */
const REACH_DEADLINE_MS = 5_000;

/** What an LM Studio too old for the catalogue route is told. */
const LMSTUDIO_OLD =
  'This LM Studio is older than 0.4.0. Update it, or add it by hand as an OpenAI-compatible provider.';

/** What a runtime that answered 401 is told, since the key field beside
 *  the row is the remedy. */
const REQUIRE_AUTH =
  "LM Studio's Require Authentication is on. Paste the token from LM Studio's own settings on this row.";

/** The record fields an adapter reads. */
export interface RecordFacts {
  id: string;
  kind: ProviderKind;
  contextTokens?: number;
  tools?: boolean;
  vision?: boolean;
}

/** Where this machine's Ollama listens: the variable Ollama itself binds
 *  by, where the person set one, else Ollama's own port. */
async function ollamaHost(): Promise<string> {
  const stated = process.env.OLLAMA_HOST?.trim();
  if (!stated) return 'http://127.0.0.1:11434';
  return /^https?:\/\//.test(stated) ? stated.replace(/\/$/, '') : `http://${stated}`;
}

const exists = (path: string, mode?: number): Promise<boolean> =>
  access(path, mode).then(
    () => true,
    () => false,
  );

/** Ollama's install: its own folder on Windows, its program on the `PATH`
 *  elsewhere. */
async function ollamaInstalled(): Promise<boolean> {
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local');
    return exists(join(local, 'Programs', 'Ollama', 'ollama.exe'));
  }
  const folders = (process.env.PATH ?? '').split(delimiter).filter(Boolean);
  const found = await Promise.all(
    folders.map((folder) => exists(join(folder, 'ollama'), constants.X_OK)),
  );
  return found.includes(true);
}

/** LM Studio's home: the folder its pointer file names, else its default. */
async function lmStudioHome(): Promise<string> {
  const pointer = await readFile(join(homedir(), '.lmstudio-home-pointer'), 'utf8').catch(() => '');
  return pointer.trim() || join(homedir(), '.lmstudio');
}

/** Where LM Studio's server listens, as its own server settings say. A
 *  server bound to every interface is reached on loopback; LM Studio
 *  serves on 1234 until its settings name another port. */
async function lmStudioHost(): Promise<string> {
  const file = join(await lmStudioHome(), '.internal', 'http-server-config.json');
  const config = (await readFile(file, 'utf8')
    .then((text) => JSON.parse(text) as unknown)
    .catch(() => null)) as { networkInterface?: unknown; port?: unknown } | null;
  const stated = typeof config?.networkInterface === 'string' ? config.networkInterface : '';
  const host = !stated || stated === '0.0.0.0' || stated === '::' ? '127.0.0.1' : stated;
  const port = typeof config?.port === 'number' ? config.port : 1234;
  return `http://${host.includes(':') ? `[${host}]` : host}:${port}`;
}

/** A runtime a person installs themselves and Hearthscale never starts. */
export interface Runtime {
  id: string;
  kind: ProviderKind;
  label: string;
  /** Where its server listens, from the runtime's own settings. */
  baseUrl(): Promise<string>;
  probe: string;
  /** Whether it is on this computer, running or not. */
  installed(): Promise<boolean>;
  /** What its row says while it is installed and its server does not run. */
  stopped: string;
}

/** The runtimes looked for at every discovery. */
export const RUNTIMES: Runtime[] = [
  {
    id: 'ollama',
    kind: 'ollama',
    label: 'Ollama',
    baseUrl: ollamaHost,
    probe: '/api/version',
    installed: ollamaInstalled,
    stopped: 'Ollama is installed, and it is not running. Open Ollama to use its models here.',
  },
  {
    id: 'lmstudio',
    kind: 'lmstudio',
    label: 'LM Studio',
    baseUrl: lmStudioHost,
    probe: '/api/v1/models',
    installed: async () => exists(await lmStudioHome()),
    stopped:
      "LM Studio is installed. Its server is not running: start it in LM Studio's Developer tab.",
  },
];

/** Whether anything is behind a URL: any answer means the software is
 *  there, a refused connection means nothing is listening. */
export async function answers(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(DISCOVERY_DEADLINE_MS) });
    return true;
  } catch {
    return false;
  }
}

/** Where a record's bytes go, read from the host its base URL names:
 *  loopback is `local`, a private or link-local address, a `.local`
 *  name and a single-label host are `lan`, every other host is `cloud`. */
export function place(baseUrl: string): ModelCard['location'] {
  let host: string;
  try {
    host = new URL(baseUrl).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    return 'cloud';
  }
  if (host === 'localhost' || host === '::1' || /^(127\.|::ffff:7f[0-9a-f]{2}:)/.test(host))
    return 'local';
  if (host.includes(':')) return /^(f[cd]|fe[89ab])/.test(host) ? 'lan' : 'cloud';
  if (/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return 'lan';
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return 'cloud';
  return host.endsWith('.local') || !host.includes('.') ? 'lan' : 'cloud';
}

/** Every card one record serves, from the catalogue its kind publishes.
 *  A refusal carries the provider's own words and a code that decides
 *  the row it leaves. */
export async function cardsFrom(
  record: RecordFacts,
  location: ModelCard['location'],
  endpoint: Endpoint,
): Promise<ModelCard[]> {
  switch (record.kind) {
    case 'openai-compatible':
      return openAiCards(
        record,
        location,
        await catalogue<OpenAiModels>(endpoint, '/models', record),
      );
    case 'ollama':
      return ollamaCards(record, location, endpoint);
    case 'lmstudio':
      return lmStudioCards(
        record,
        location,
        await catalogue<LmStudioModels>(endpoint, '/api/v1/models', record),
      );
    case 'hearthd':
      throw new ModelError(
        'engine_failed',
        'a Server publishes its catalogue on its own stream',
        record.id,
        false,
      );
  }
}

async function catalogue<T>(endpoint: Endpoint, path: string, record: RecordFacts): Promise<T> {
  const res = await within(endpoint, path);
  if (!res.ok) throw await catalogueRefusal(res, record);
  return (await res.json()) as T;
}

/** One call a probe makes, under the deadline a row waits for. */
async function within(endpoint: Endpoint, path: string, init?: RequestInit): Promise<Response> {
  return send(endpoint, path, { ...init, signal: AbortSignal.timeout(REACH_DEADLINE_MS) });
}

async function catalogueRefusal(res: Response, record: RecordFacts): Promise<ModelError> {
  const text = await res.text().catch(() => '');
  if (res.status === 404 && record.kind === 'lmstudio') {
    return new ModelError('engine_failed', LMSTUDIO_OLD, record.id, false);
  }
  let message = text.trim();
  try {
    const body = JSON.parse(text) as { error?: unknown };
    if (typeof body.error === 'string') message = body.error;
    else if (body.error && typeof body.error === 'object') {
      const stated = (body.error as { message?: unknown }).message;
      if (typeof stated === 'string') message = stated;
    }
  } catch {
    // Not JSON: the text itself is the message.
  }
  if (res.status === 401 || res.status === 403) {
    return new ModelError(
      'upstream_auth',
      record.kind === 'lmstudio' ? REQUIRE_AUTH : message || `HTTP ${res.status}`,
      record.id,
      false,
    );
  }
  return new ModelError(
    res.status >= 500 ? 'upstream_unavailable' : 'engine_failed',
    message || `HTTP ${res.status}`,
    record.id,
    res.status >= 500,
  );
}

function cardHead(
  record: RecordFacts,
  location: ModelCard['location'],
  model: string,
  label: string,
): Pick<ModelCard, 'id' | 'provider' | 'label' | 'location' | 'state'> {
  return { id: `${record.id}/${model}`, provider: record.id, label, location, state: 'ready' };
}

interface OpenAiModels {
  data?: { id?: unknown }[];
}

/** `GET /v1/models` reports a list of ids and nothing else, so the window
 *  and the two capabilities are what the record states. */
function openAiCards(
  record: RecordFacts,
  location: ModelCard['location'],
  body: OpenAiModels,
): ModelCard[] {
  const out: ModelCard[] = [];
  for (const row of body.data ?? []) {
    if (typeof row.id !== 'string' || !row.id) continue;
    out.push({
      ...cardHead(record, location, row.id, row.id),
      kind: 'chat',
      ...(record.contextTokens && { contextTokens: record.contextTokens }),
      tools: record.tools ?? false,
      vision: record.vision ?? false,
    });
  }
  return out;
}

interface OllamaTags {
  models?: { name?: unknown; digest?: unknown; details?: { parameter_size?: unknown } }[];
}

/** `POST /api/show` costs a round trip per model, and a digest names the
 *  content it answers about, so an answer is held for the life of the
 *  daemon. */
const ollamaShown = new Map<string, string[]>();

/** Ollama states a model's capabilities on a call of its own and its
 *  rounded parameter count on the library listing. It reports no window,
 *  so a card's window is the number the person entered on the record. */
async function ollamaCards(
  record: RecordFacts,
  location: ModelCard['location'],
  endpoint: Endpoint,
): Promise<ModelCard[]> {
  const tags = await catalogue<OllamaTags>(endpoint, '/api/tags', record);
  const out: ModelCard[] = [];
  for (const row of tags.models ?? []) {
    if (typeof row.name !== 'string' || typeof row.digest !== 'string') continue;
    let capabilities = ollamaShown.get(row.digest);
    if (!capabilities) {
      capabilities = await ollamaShow(endpoint, record, row.name);
      ollamaShown.set(row.digest, capabilities);
    }
    const params = parseParams(row.details?.parameter_size);
    out.push({
      ...cardHead(record, location, row.name, row.name),
      kind: capabilities.includes('embedding') ? 'embedding' : 'chat',
      ...(record.contextTokens && { contextTokens: record.contextTokens }),
      tools: capabilities.includes('tools'),
      vision: capabilities.includes('vision'),
      ...(params !== undefined && { params }),
    });
  }
  return out;
}

async function ollamaShow(
  endpoint: Endpoint,
  record: RecordFacts,
  model: string,
): Promise<string[]> {
  const res = await within(endpoint, '/api/show', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model }),
  });
  if (!res.ok) throw await catalogueRefusal(res, record);
  const body = (await res.json()) as { capabilities?: unknown };
  const stated = Array.isArray(body.capabilities) ? body.capabilities : [];
  return stated.filter((c): c is string => typeof c === 'string');
}

interface LmStudioModels {
  models?: {
    key?: unknown;
    display_name?: unknown;
    type?: unknown;
    params_string?: unknown;
    loaded_instances?: { config?: { context_length?: unknown } }[];
    capabilities?: { vision?: unknown; trained_for_tool_use?: unknown };
  }[];
}

/** LM Studio reports its whole library and what is loaded in one
 *  document. A loaded instance's `context_length` is what was allocated
 *  and is the window; an unloaded model's maximum is what the weights
 *  support and never a budget, so its window is the record's. */
function lmStudioCards(
  record: RecordFacts,
  location: ModelCard['location'],
  body: LmStudioModels,
): ModelCard[] {
  const out: ModelCard[] = [];
  for (const row of body.models ?? []) {
    if (typeof row.key !== 'string' || !row.key) continue;
    if (row.type !== 'llm' && row.type !== 'embedding') continue;
    const loaded = row.loaded_instances?.[0]?.config?.context_length;
    const window = typeof loaded === 'number' ? loaded : record.contextTokens;
    const params = parseParams(row.params_string);
    out.push({
      ...cardHead(
        record,
        location,
        row.key,
        typeof row.display_name === 'string' ? row.display_name : row.key,
      ),
      kind: row.type === 'embedding' ? 'embedding' : 'chat',
      ...(window && { contextTokens: window }),
      tools: row.capabilities?.trained_for_tool_use === true,
      vision: row.capabilities?.vision === true,
      ...(params !== undefined && { params }),
    });
  }
  return out;
}

/** A rounded parameter string as a raw count: `"3.2B"` is 3.2 billion,
 *  and a mixture's `"26B-A4B"` is its total, the count before the dash. */
function parseParams(stated: unknown): number | undefined {
  if (typeof stated !== 'string') return undefined;
  const match = /^(\d+(?:\.\d+)?)\s*([kmb])/i.exec(stated.trim());
  if (!match) return undefined;
  const [, size, unit] = match;
  const scale = { k: 1e3, m: 1e6, b: 1e9 }[unit?.toLowerCase() ?? ''];
  return scale === undefined ? undefined : Math.round(Number(size) * scale);
}
