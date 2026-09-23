/**
 * The renderer's client for the platform session API. The renderer is one
 * surface among equals: the same calls a paired remote surface makes, spoken
 * over localhost. The event stream owns a reconnect state machine — a
 * dropped connection resumes from the last durable seq and replays what it
 * missed, so the transcript completes itself after a network drop.
 */
import type {
  AppInference,
  AccountDirectory,
  AccountState,
  AppCatalogEntry,
  AppLeftover,
  Ask,
  AskAnswer,
  CatalogModel,
  ConnectorConfig,
  ConnectorInfo,
  Grant,
  InferenceCatalog,
  InferenceError,
  LevelState,
  MarketEntry,
  ModelCatalog,
  PermissionLevel,
  PlatformEvent,
  PlatformHello,
  ProjectRecord,
  ProviderStatus,
  SessionEntry,
  SessionHarness,
  SessionSummary,
  TerminalFrame,
  TerminalSnapshot,
} from '@hearthscale/contract';

const { harnessUrl, token } = window.hearthscale;

/** An authenticated request to the session server; the raw Response, for
 *  callers that want more than JSON. */
export function request(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${harnessUrl}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
    },
  });
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await request(path, init);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

export const getHello = () => api<PlatformHello>('/hello');

export const listSessions = (options?: {
  app?: string;
  archived?: boolean;
  spawnedBy?: string;
}) => {
  const query = new URLSearchParams();
  if (options?.app) query.set('app', options.app);
  if (options?.archived) query.set('archived', 'true');
  if (options?.spawnedBy) query.set('spawnedBy', options.spawnedBy);
  const qs = query.toString();
  return api<SessionSummary[]>(qs ? `/session?${qs}` : '/session');
};

/** A title, or any filing field; the platform writes the log entry. */
export const patchSession = (
  id: string,
  body: {
    title?: string;
    project?: string | null;
    pinned?: boolean;
    archived?: boolean;
    rank?: number;
  },
) => api<SessionSummary>(`/session/${id}`, { method: 'PATCH', body: JSON.stringify(body) });

export const getSession = (id: string) => api<SessionSummary>(`/session/${id}`);

/** What the session's next turn would carry: the card, the tool budget,
 *  and what each attached connector cost the walk. Every number a surface
 *  shows about the tool block comes from here. */
export const getHarness = (id: string) => api<SessionHarness>(`/session/${id}/harness`);

export const listLeftovers = () => api<AppLeftover[]>('/app/leftover');

export const removeLeftover = (id: string) =>
  api<{ removed: boolean; sessions: number }>(`/app/leftover/${id}`, { method: 'DELETE' });

export const listApps = () => api<AppCatalogEntry[]>('/app');

/** An app's name for its id; the id itself for an app the catalogue does
 *  not list. */
export const nameOfApp = (apps: AppCatalogEntry[], id: string): string =>
  apps.find((a) => a.manifest.id === id)?.manifest.name ?? id;

/** The merged catalogue: every provider, every model card under the one
 *  id scheme, the role defaults and what each app resolves to. The
 *  renderer never opens its own connection to an engine. */
export const getInferenceModels = () => api<InferenceCatalog>('/inference/models');

/** This computer's engine library: every curated row in every state, and
 *  the tier this machine's memory earns. The merged catalogue holds only
 *  what can be run now, so a row still to be downloaded is read here. */
export const getDeviceModels = () => api<ModelCatalog>('/inference/device');

/** A call whose refusal the daemon words itself — a derived record that
 *  cannot be removed, an app whose backend failed to start — so the error
 *  carries that sentence rather than the status. */
async function worded<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await request(path, init);
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `${path}: HTTP ${res.status}`);
  return body;
}

/** Every provider record, without the models it serves. */
export const listProviders = () => api<ProviderStatus[]>('/provider');

/** The record the Add provider form creates. The key goes to the OS
 *  keychain and is never answered back. */
export interface ProviderDraft {
  kind: 'openai-compatible';
  label: string;
  baseUrl: string;
  key?: string;
  contextTokens?: number;
  tools?: boolean;
  vision?: boolean;
}

export const createProvider = (draft: ProviderDraft) =>
  worded<ProviderStatus>('/provider', { method: 'POST', body: JSON.stringify(draft) });

/** Folds the session's history on demand. `turn-running` says a turn holds the
 *  session; `compacted: false` says there was nothing to fold. */
export const compactSession = async (
  id: string,
): Promise<{ compacted: boolean } | { error: string }> => {
  const res = await request(`/session/${id}/compact`, { method: 'POST' });
  const body = (await res.json()) as { compacted?: boolean; error?: string };
  return res.ok
    ? { compacted: body.compacted === true }
    : { error: body.error ?? `HTTP ${res.status}` };
};

/** The link state this computer holds, and nothing the api answers: the
 *  call reaches no network and an unlinked computer answers it at once. */
export const getAccount = () => api<AccountState>('/account');

/** Starts a link and answers the approval URL. A second call while one is
 *  in flight answers the same URL and starts no second flow. */
export const startAccountLink = async (): Promise<
  { linking: string } | { status: number; error: string }
> => {
  const res = await request('/account/link', { method: 'POST' });
  const body = (await res.json()) as { linking: string; error: string };
  return res.ok ? { linking: body.linking } : { status: res.status, error: body.error };
};

/** The account's computers, or which of the two reasons the list is not
 *  there: no account is linked on this computer, or the account service
 *  did not answer. Nothing caches it — the listing lives for as long as
 *  the surface that read it is open. */
export const getAccountDirectory = async (): Promise<
  AccountDirectory | 'unlinked' | 'unavailable'
> => {
  const res = await request('/account/directory');
  if (res.status === 401) return 'unlinked';
  if (!res.ok) return 'unavailable';
  return (await res.json()) as AccountDirectory;
};

/** One of the account's computers as a source of compute. No address is
 *  typed and none is stored: the endpoint id is dialled on its own, and
 *  the name is the one the directory showed. */
export const addComputer = (endpointId: string, name: string) =>
  worded<ProviderStatus>('/provider', {
    method: 'POST',
    body: JSON.stringify({ kind: 'hearthd', label: name, remote: { endpointId, name } }),
  });

/** One field of a record the user created, or an override on one the
 *  registry derives. An empty `key` deletes the stored one. */
export const patchProvider = (
  id: string,
  patch: {
    label?: string;
    baseUrl?: string;
    key?: string;
    contextTokens?: number;
    tools?: boolean;
    vision?: boolean;
    binPath?: string;
  },
) => worded<ProviderStatus>(`/provider/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });

export const deleteProvider = (id: string) =>
  worded<{ removed: string }>(`/provider/${id}`, { method: 'DELETE' });

export const checkProvider = (id: string) =>
  worded<ProviderStatus>(`/provider/${id}/check`, { method: 'POST' });

/** A role default across every app, or null to clear the `chat`
 *  preference and return each app to the automatic pick. */
export const setInferenceRole = (role: 'chat' | 'utility', model: string | null) =>
  worded<{ model: string | null }>(`/inference/role/${role}`, {
    method: 'PUT',
    body: JSON.stringify({ model }),
  });

/** One app's own model, or null to return it to the automatic pick. */
export const setAppModel = (app: string, model: string | null) =>
  worded<{ model: string | null }>(`/inference/app/${app}/model`, {
    method: 'PUT',
    body: JSON.stringify({ model }),
  });

/** Starts a download of one catalogue row on this computer's engine and
 *  answers the row it started. Progress arrives as `model/residency`
 *  frames on the event stream, under the engine's own id. */
export async function pullModel(model: string): Promise<CatalogModel> {
  const res = await request('/inference/models/pull', {
    method: 'POST',
    body: JSON.stringify({ model }),
  });
  const body = (await res.json()) as CatalogModel & Partial<InferenceError>;
  if (!res.ok) throw new Error(body.error?.message ?? `HTTP ${res.status}`);
  return body;
}

export const enableApp = (id: string) =>
  api<AppCatalogEntry>(`/app/${id}/enable`, { method: 'POST' });

/** The app's inference slots as their Server holds them. */
export const getAppInference = (id: string) => api<AppInference>(`/app/${id}/inference`);

/** Asks the app's Server to prepare a plan for each slot, so the enable
 *  card can show what enabling installs. */
export const prepareAppInference = (id: string) =>
  api<AppInference>(`/app/${id}/inference/prepare`, { method: 'POST' });

/** Prepares and commits every slot with no plan, and commits again every
 *  slot whose plan failed, was denied or expired. */
export const repairAppInference = (id: string) =>
  api<AppInference>(`/app/${id}/inference/repair`, { method: 'POST' });

/** Moves the app's slots to another Server: a provider record id. */
export const setAppInferenceTarget = (id: string, provider: string) =>
  api<AppInference>(`/app/${id}/inference/target`, {
    method: 'PUT',
    body: JSON.stringify({ provider }),
  });

export const disableApp = (id: string) =>
  api<AppCatalogEntry>(`/app/${id}/disable`, { method: 'POST' });

export const revokeApp = (id: string) => api(`/app/${id}/revoke`, { method: 'POST' });

export const deleteSessionsOfApp = (app: string) =>
  api<{ deleted: number }>(`/session?app=${encodeURIComponent(app)}`, { method: 'DELETE' });

export const callApp = (id: string, name: string, body?: unknown) =>
  api<{ value: unknown }>(`/app/${id}/call`, {
    method: 'POST',
    body: JSON.stringify({ name, body: body ?? null }),
  });

export const createSession = (app: string, project: string | null) =>
  api<SessionSummary>('/session', { method: 'POST', body: JSON.stringify({ app, project }) });

export const listProjects = (app?: string) =>
  api<ProjectRecord[]>(app ? `/project?app=${encodeURIComponent(app)}` : '/project');

export const createProject = (app: string, name: string) =>
  api<ProjectRecord>('/project', { method: 'POST', body: JSON.stringify({ app, name }) });

export const patchProject = (
  id: string,
  body: { name?: string; instructions?: string; rank?: number },
) => api<ProjectRecord>(`/project/${id}`, { method: 'PATCH', body: JSON.stringify(body) });

export const deleteProject = (id: string) => api(`/project/${id}`, { method: 'DELETE' });

export const attachRoot = (app: string, path: string) =>
  api(`/app/${app}/root`, { method: 'POST', body: JSON.stringify({ path }) });

/** One hit from the workspace walker: a path relative to the session's
 *  own folder, with `/` separators. */
export interface FoundEntry {
  path: string;
  dir: boolean;
}

/** Ranked matches under the session's workspace. The platform resolves
 *  that folder, so the renderer names no absolute path of its own. */
export const findFiles = (session: string, q: string, limit = 50) =>
  api<{ entries: FoundEntry[]; truncated: boolean }>(
    `/fs/find?session=${encodeURIComponent(session)}&q=${encodeURIComponent(q)}&limit=${limit}`,
  );

/** One skill the session's turn carries. */
export interface SkillRow {
  name: string;
  description: string;
  source: 'user' | 'app';
  app?: string;
}

/** One name two folders claim: the owner whose copy discovery kept, and
 *  the owners whose copies it dropped. An owner is an app id, or `user`
 *  for the data root's own skills folder. */
export interface SkillClash {
  name: string;
  kept: string;
  dropped: string[];
}

export interface SkillIndex {
  skills: SkillRow[];
  collisions: SkillClash[];
}

export const listSkills = (session: string) =>
  api<SkillIndex>(`/skill?session=${encodeURIComponent(session)}`);

/** Every skill on this machine, for a surface that belongs to no session:
 *  the data root's own and each enabled app's, a displaced copy included. */
export const listAllSkills = () => api<SkillIndex>('/skill');

/** One extension, the apps that declare a reader for it, and the app (if
 *  any) promoted to serve it install-wide. */
export interface ReaderClaim {
  ext: string;
  apps: string[];
  promoted: string | null;
}

export const listReaderClaims = () => api<ReaderClaim[]>('/reader');

export const promoteReader = (ext: string, app: string | null) =>
  api<{ ok: true }>(`/reader/${encodeURIComponent(ext)}/promote`, {
    method: 'POST',
    body: JSON.stringify({ app }),
  });

async function ndjson(path: string): Promise<SessionEntry[]> {
  const res = await request(path);
  if (!res.ok) throw new Error(`entries: HTTP ${res.status}`);
  const text = await res.text();
  return text
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as SessionEntry);
}

/** The current branch's transcript. */
export const getLeafEntries = (id: string) => ndjson(`/session/${id}/entries?path=leaf`);

/** The whole log, every branch included. */
export const getEntries = (id: string) => ndjson(`/session/${id}/entries`);

/** Moves the branch tip; `''` is the root. A stale `expectedLeaf` is refused. */
export const setLeaf = (id: string, body: { leaf: string; expectedLeaf: string }) =>
  api<{ leaf: string }>(`/session/${id}/leaf`, { method: 'POST', body: JSON.stringify(body) });

/** A new session carrying the path down to `leaf`. */
export const forkSession = (id: string, body: { leaf: string }) =>
  api<SessionSummary>(`/session/${id}/fork`, { method: 'POST', body: JSON.stringify(body) });

export const sendMessage = (
  id: string,
  body: { text: string; attach?: string[]; model?: string; expectedLeaf?: string },
) => worded(`/session/${id}/message`, { method: 'POST', body: JSON.stringify(body) });

export const describeImage = (id: string, handle: string) =>
  api(`/session/${id}/describe`, { method: 'POST', body: JSON.stringify({ handle }) });

export const abortTurn = (id: string) => api(`/session/${id}/abort`, { method: 'POST' });

export const deleteSession = (id: string) => api(`/session/${id}`, { method: 'DELETE' });

export const listAsks = () => api<Ask[]>('/ask');

export const answerAsk = (id: string, answer: AskAnswer) =>
  api(`/ask/${id}`, { method: 'POST', body: JSON.stringify(answer) });

export const listGrants = () => api<Grant[]>('/grant');

/** Records one durable allowance. The label is the words the surface
 *  showed, which is what canon means by "what the user was shown". */
export const createGrant = (grant: Omit<Grant, 'createdAt'>) =>
  api<Grant>('/grant', { method: 'POST', body: JSON.stringify(grant) });

export const revokeGrant = (grant: Grant) =>
  api('/grant/revoke', {
    method: 'POST',
    body: JSON.stringify({
      principal: grant.principal,
      capability: grant.capability,
      subject: grant.subject,
    }),
  });

export const listConnectors = () => api<ConnectorInfo[]>('/connector');

export const upsertConnector = (config: ConnectorConfig, secrets?: Record<string, string>) =>
  api<ConnectorInfo>('/connector', { method: 'POST', body: JSON.stringify({ config, secrets }) });

export const removeConnector = (id: string) => api(`/connector/${id}`, { method: 'DELETE' });

/** The catalogue in force: what is on offer, when the registry last
 *  answered, and whether that answer is older than the refresh period. */
export interface MarketListing {
  entries: MarketEntry[];
  fetchedAt: string | null;
  stale: boolean;
  /** The ids this machine took from the catalogue. */
  installed: string[];
}

export const getMarket = () => api<MarketListing>('/market');

/** One conditional GET against the registry. An unreachable host is a
 *  refusal here and the catalogue in hand stands. */
export const refreshMarket = () =>
  api<{ status: 200 | 304; fetchedAt: string }>('/market/refresh', { method: 'POST' });

/** Installs one catalogue entry, and re-installs one whose entry changed.
 *  A refusal carries the daemon's own line, which the page draws. */
export async function installMarketEntry(id: string): Promise<void> {
  const res = await request(`/market/install/${id}`, { method: 'POST' });
  if (res.ok) return;
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  throw new Error(body?.error ?? `/market/install/${id}: HTTP ${res.status}`);
}

/** Deletes the app's folder. Its sessions, grants, attachments and data
 *  stay as a leftover until `removeLeftover` clears them. */
export const removeApp = (id: string) => api<{ removed: true }>(`/app/${id}`, { method: 'DELETE' });

export const connectorAction = (id: string, action: 'reconnect' | 'disconnect' | 'logout') =>
  api(`/connector/${id}/${action}`, { method: 'POST' });

export const setConnectorToolOn = (connector: string, tool: string, on: boolean) =>
  api(`/connector/${connector}/tool/${encodeURIComponent(tool)}`, {
    method: 'PATCH',
    body: JSON.stringify({ on }),
  });

export const setConnectorDisabled = (app: string, connector: string, disabled: boolean) =>
  api(`/connector/attach/${app}/${connector}`, {
    method: 'PATCH',
    body: JSON.stringify({ disabled }),
  });

export const attachConnector = (app: string, connector: string) =>
  api(`/connector/attach/${app}/${connector}`, { method: 'PUT' });

export const detachConnector = (app: string, connector: string) =>
  api(`/connector/attach/${app}/${connector}`, { method: 'DELETE' });

export const getLevel = () => api<LevelState>('/level');

/** One assignment: the global level without an `app`, or one app's own,
 *  which `null` clears so the app follows the global level again. */
export const setLevel = (app: string | undefined, level: PermissionLevel | null) =>
  api<LevelState>('/level', { method: 'PUT', body: JSON.stringify({ app, level }) });

/** A repository the user attached, as `git` reports it: its own top level,
 *  which is what every later call names it by, and the branch checked out
 *  there. */
export interface RepoHead {
  root: string;
  branch: string;
}

/** The two words the root guard answers with, in the sentences a panel
 *  shows; every other refusal already carries `git`'s own sentence. Each
 *  one raised a `root` ask, which is what the reader answers. */
const VCS_REFUSAL: Record<string, string> = {
  'deny-read': 'This folder holds credentials or another program’s secrets.',
  'outside-roots': 'This folder is outside every folder you have granted.',
};

/** The daemon's own sentence for a refusal, so a panel shows why rather
 *  than a status code — a machine without `git` reads it. */
async function vcs<T>(path: string): Promise<T> {
  const res = await request(path);
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) {
    const refused = body?.error;
    throw new Error((refused && VCS_REFUSAL[refused]) ?? refused ?? `${path}: HTTP ${res.status}`);
  }
  return body;
}

/** What `git` says about one folder, or `null` where it is in no
 *  repository. */
export async function getRepo(path: string): Promise<RepoHead | null> {
  const answer = await vcs<{ root?: string; branch?: string }>(
    `/vcs/repo?path=${encodeURIComponent(path)}`,
  );
  return answer.root === undefined ? null : { root: answer.root, branch: answer.branch ?? '' };
}

/** The branches a diff can be taken against, newest first. */
export const getRefs = (root: string) =>
  vcs<{ current: string; branches: string[] }>(`/vcs/refs?root=${encodeURIComponent(root)}`);

/** One scope's patch. `truncated` says the cap cut it, and what came back
 *  is then whole files up to the cut. */
export function getDiff(source: {
  root: string;
  scope: 'working' | 'staged' | 'branch';
  base?: string;
  paths?: string[];
}): Promise<{ patch: string; truncated: boolean }> {
  const query = new URLSearchParams({ root: source.root, scope: source.scope });
  if (source.base) query.set('base', source.base);
  for (const path of source.paths ?? []) query.append('paths', path);
  return vcs<{ patch: string; truncated: boolean }>(`/vcs/diff?${query.toString()}`);
}

/** What opening a terminal answered. A refusal carries the daemon's own
 *  word for it: the folder is outside every granted root, or the card that
 *  grants a shell there is open and unanswered. */
export type TerminalOpened =
  { ok: true; snapshot: TerminalSnapshot } | { ok: false; error: string };

/** Opens a terminal under an id the panel chose, or re-attaches the one
 *  that id already names. */
export async function openTerminal(body: {
  id: string;
  app: string;
  cwd: string;
  cols: number;
  rows: number;
}): Promise<TerminalOpened> {
  const res = await request('/terminal', { method: 'POST', body: JSON.stringify(body) });
  const answer = (await res.json().catch(() => null)) as
    (TerminalSnapshot & { error?: string }) | null;
  if (res.ok && answer) return { ok: true, snapshot: answer };
  return { ok: false, error: answer?.error ?? `terminal: HTTP ${res.status}` };
}

export const writeTerminal = (id: string, data: string) =>
  api<{ ok: true }>(`/terminal/${id}/write`, { method: 'POST', body: JSON.stringify({ data }) });

export const resizeTerminal = (id: string, cols: number, rows: number) =>
  api<{ ok: true }>(`/terminal/${id}/resize`, {
    method: 'POST',
    body: JSON.stringify({ cols, rows }),
  });

export const closeTerminal = (id: string) =>
  api<{ closed: true }>(`/terminal/${id}`, { method: 'DELETE' });

/** Reads one terminal's frames until the caller stops: the snapshot, then
 *  the output as it comes, then the exit. Over fetch, because EventSource
 *  cannot carry the Authorization header. The stream answers only for an
 *  id the platform holds, so `onGone` is how a caller learns that the
 *  shell that id named is not there. */
export function subscribeTerminal(
  id: string,
  onFrame: (frame: TerminalFrame) => void,
  onGone: () => void,
): () => void {
  const controller = new AbortController();
  void (async () => {
    const res = await fetch(`${harnessUrl}/terminal/${id}/stream`, {
      headers: { authorization: `Bearer ${token}` },
      signal: controller.signal,
    }).catch(() => null);
    if (res?.status === 404) {
      onGone();
      return;
    }
    if (!res?.ok || !res.body) return;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read().catch(() => ({ done: true, value: undefined }));
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      let cut;
      while ((cut = buffer.indexOf('\n\n')) !== -1) {
        const lines = buffer.slice(0, cut).split('\n');
        buffer = buffer.slice(cut + 2);
        for (const line of lines) {
          if (line.startsWith('data: ')) onFrame(JSON.parse(line.slice(6)) as TerminalFrame);
        }
      }
    }
  })();
  return () => controller.abort();
}

export interface EventSubscription {
  onEvent: (event: PlatformEvent) => void;
  /** The stream came back after a drop; server-scope state (session list,
   *  grants) may have changed while it was away. */
  onReconnect?: () => void;
}

/**
 * Reads the SSE event stream; returns the unsubscribe. Implemented over
 * fetch because EventSource cannot carry the Authorization header.
 *
 * The state machine: track the last durable seq, reconnect with jittered
 * exponential backoff (0.5 s to 30 s), resume with `after=<seq>` so missed
 * entries replay. A `resync` frame means the queue overflowed or the
 * cursor named a different data root; the durable cursor stands and the
 * caller refetches server-scope state.
 */
export function subscribeEvents(subscription: EventSubscription): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let lastSeq: number | null = null;
  let attempt = 0;

  void (async () => {
    while (!stopped) {
      controller = new AbortController();
      try {
        const suffix = lastSeq !== null ? `?after=${lastSeq}` : '';
        const res = await fetch(`${harnessUrl}/event${suffix}`, {
          headers: { authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) throw new Error(`event: HTTP ${res.status}`);
        if (attempt > 0) subscription.onReconnect?.();
        attempt = 0;

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let cut;
          while ((cut = buffer.indexOf('\n\n')) !== -1) {
            const lines = buffer.slice(0, cut).split('\n');
            buffer = buffer.slice(cut + 2);
            for (const line of lines) {
              if (!line.startsWith('data: ')) continue;
              const event = JSON.parse(line.slice(6)) as PlatformEvent;
              if (event.type === 'entry') lastSeq = Math.max(lastSeq ?? 0, event.seq);
              if (event.type === 'resync') {
                subscription.onReconnect?.();
                continue;
              }
              subscription.onEvent(event);
            }
          }
        }
      } catch {
        // The drop is the normal path; the backoff below is the answer.
      }
      if (stopped) return;
      const delay = Math.min(30_000, 500 * 2 ** attempt) * (0.5 + Math.random());
      attempt = Math.min(attempt + 1, 7);
      await new Promise((resolveDelay) => setTimeout(resolveDelay, delay));
    }
  })();

  return () => {
    stopped = true;
    controller?.abort();
  };
}
