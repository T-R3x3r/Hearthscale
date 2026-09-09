/**
 * The subscription adapter: one long-lived `codex app-server` child,
 * newline-delimited JSON-RPC on its stdin and stdout, one Codex thread
 * per turn.
 *
 * Three rules shape it. The credential stays inside the vendor's binary —
 * this file never starts a login, never reads `auth.json` and sets no
 * `CODEX_HOME`, so the account is the user's own `~/.codex`. The process
 * holding the model executes nothing: every tool the agent may reach is
 * one of ours, served for that turn alone through the bridge, and every
 * approval the agent asks for besides is denied with the reason. And a
 * turn that is abandoned ends the thread alone, so the child is still
 * there for the next one.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { accessSync, constants, mkdtempSync, rmSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createInterface } from 'node:readline';
import type {
  ChatCompletionChunk,
  ChatCompletionRequest,
  ChatMessage,
  InferenceErrorCode,
  ProviderStatus,
  ToolCall,
} from '@hearthscale/contract';
import type { InferenceProvider } from '@hearthscale/agent';
import { InferenceError } from '../inference.ts';
import { ToolBridge, type TurnBridge } from './bridge.ts';
import type {
  Account,
  AgentMessageDeltaNotification,
  CodexErrorInfo,
  ErrorNotification,
  ConfigReadResponse,
  GetAccountResponse,
  InitializeParams,
  InitializeResponse,
  McpServerOverride,
  Model,
  ModelListResponse,
  ThreadConfigOverride,
  ThreadStartResponse,
  ThreadTokenUsageUpdatedNotification,
  TurnCompletedNotification,
  TurnError,
  TurnStartResponse,
  UserInput,
} from './protocol.ts';

/** The handshake's ceiling: a binary that starts and then says nothing is
 *  a protocol failure, and the row must be able to say so. */
const HANDSHAKE_DEADLINE_MS = 10_000;

/** No line on stdout for this long ends the turn, as it ends an HTTP one:
 *  for a child process any JSON-RPC line is the progress signal. */
const IDLE_DEADLINE_MS = 60_000;

/** What every approval request is answered with. */
const DENIAL = 'Hearthscale runs tools; this agent may not.';

/** What the CLI is called on every platform. */
const BINARY = 'codex';

/** What the turn's own MCP server is called inside the thread. */
const BRIDGE_NAME = 'hearthscale';

/** How long the bridge has to answer its handshake, and how long one
 *  gated call may take — long enough for a person to answer a consent
 *  card, since that is what the call is waiting on. */
const BRIDGE_STARTUP_SEC = 30;
const BRIDGE_CALL_SEC = 900;

/** The vendor's own features that let its process act on this machine —
 *  its shells, the image it reads off disk, and the commands its
 *  configuration hooks run. Each is off for every thread: §2 rule 1 says
 *  the process holding the model executes nothing, and the tools the
 *  bridge serves are the turn's only way to act. A name the installed CLI
 *  does not know is ignored by it. */
const DISABLED_FEATURES = [
  'shell_tool',
  'unified_exec',
  'view_image',
  'hooks',
  'browser_use',
  'browser_use_external',
  'browser_use_full_cdp_access',
  'computer_use',
  'in_app_local_automation',
];

/** The environment a child needs to be a Node process at all. */
function inherited(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of ['PATH', 'SYSTEMROOT', 'SystemRoot', 'TEMP', 'TMP']) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  return env;
}

/** What one probe of the binary found: the row's status and its words,
 *  the account it is signed in as, and the models it offers. */
export interface CodexProbe {
  status: ProviderStatus['status'];
  message?: string;
  account?: { email: string; plan: string };
  models: { id: string; name: string }[];
}

interface Incoming {
  id?: number;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string };
}

/** The absolute path of the subscription binary: the one the user stated,
 *  otherwise the first PATH entry that exists. Null when neither answers,
 *  which is the `not-installed` row. A bare name is never spawned. */
export function findCodex(binPath?: string): string | null {
  if (binPath) return exists(binPath) ? binPath : null;
  const extensions =
    process.platform === 'win32' ? (process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';') : [''];
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!dir) continue;
    for (const ext of extensions) {
      const candidate = join(dir, BINARY + ext);
      if (exists(candidate)) return candidate;
    }
  }
  return null;
}

function exists(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** A Codex turn the caller is part-way through: the thread it runs on,
 *  its stream, and the tool surface it was started with. It outlives one
 *  `complete` call, because a tool call is proposed to the caller and
 *  answered on the caller's next request while the vendor's own turn
 *  stays open. */
interface Live {
  threadId: string;
  turnId: string;
  frames: Frames;
  bridge: TurnBridge | null;
  release: () => void;
}

export class CodexProvider implements InferenceProvider {
  private child: ChildProcess | null = null;
  private handshake: Promise<void> | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, (message: Incoming) => void>();
  private readonly watchers = new Set<(message: Incoming) => void>();
  private readonly bridge = new ToolBridge();
  /** The tables the user's own configuration fills, read once per child
   *  so each thread can switch every one of them off. */
  private configured: { servers: string[]; plugins: string[] } | null = null;
  /** An empty directory each thread runs in, so the agent's own reads
   *  reach nothing of the user's. */
  private workspace: string | null = null;
  /** Turns waiting on a proposed call, by that call's id. */
  private readonly live = new Map<string, Live>();

  constructor(
    readonly id: string,
    private readonly bin: string,
    private readonly bridgePath: string,
  ) {}

  /** Reads the account and the model list off a live child. Every failure
   *  is a status rather than a throw, and one that leaves the child in an
   *  unknown state kills it, so the next probe starts a fresh one. */
  async probe(): Promise<CodexProbe> {
    try {
      await this.connect();
      const account = await this.call<GetAccountResponse>('account/read', {});
      if (!account.account) {
        return account.requiresOpenaiAuth
          ? {
              status: 'unauthenticated',
              message: 'Sign in with `codex login`, then check again.',
              models: [],
            }
          : { status: 'ready', models: await this.models() };
      }
      const who = named(account.account);
      return { status: 'ready', ...(who && { account: who }), models: await this.models() };
    } catch (e) {
      this.close();
      return { status: 'error', message: e instanceof Error ? e.message : String(e), models: [] };
    }
  }

  /** Streams one completion. A request whose newest message answers a
   *  call this provider proposed settles that call and reads on down the
   *  vendor's own open turn; any other request opens a thread of its own,
   *  where the system prompt is the thread's base instructions, everything
   *  before the newest message is injected as history, that message is
   *  the turn's input, and the turn's tool set is served over the bridge.
   *  The thread is closed however the turn ends; the child is not. */
  async *complete(
    request: ChatCompletionRequest,
    signal: AbortSignal,
  ): AsyncIterable<ChatCompletionChunk> {
    const resumed = this.settle(request.messages);
    if (resumed) {
      yield* this.pump(resumed, request.model, signal);
      return;
    }
    const view = split(request.messages, this.id);
    try {
      await this.connect();
    } catch (e) {
      throw new InferenceError(
        'upstream_unavailable',
        e instanceof Error ? e.message : String(e),
        this.id,
      );
    }
    const frames = new Frames(this.id);
    const bridge = request.tools?.length
      ? await this.bridge.open(request.tools, (call) => frames.propose(call))
      : null;
    const started = await this.call<ThreadStartResponse>('thread/start', {
      model: request.model,
      // The child reaches the vendor and nothing else: it runs in an
      // empty directory, may not write, holds no tool but this turn's,
      // and must ask before it runs anything — and every one of those
      // asks is denied.
      cwd: this.scratch(),
      sandbox: 'read-only',
      approvalPolicy: 'untrusted',
      ephemeral: true,
      // The agent running is Hearthscale's, so the turn's system prompt
      // is the thread's base prompt: the vendor's own coding-agent
      // instructions would otherwise refuse the work its tools describe.
      ...(view.instructions && { baseInstructions: view.instructions }),
      config: this.confinement(bridge),
    });
    const threadId = started.thread.id;
    const watcher = (message: Incoming) => {
      const params = message.params as { threadId?: string } | undefined;
      if (params?.threadId !== undefined && params.threadId !== threadId) return;
      frames.take(message.method ?? '', message.params);
    };
    this.watchers.add(watcher);
    const live: Live = {
      threadId,
      turnId: '',
      frames,
      bridge,
      release: () => this.watchers.delete(watcher),
    };
    try {
      if (view.history.length > 0) {
        await this.call('thread/inject_items', { threadId, items: view.history });
      }
      live.turnId = (
        await this.call<TurnStartResponse>('turn/start', {
          threadId,
          input: [{ type: 'text', text: view.prompt }] satisfies UserInput[],
        })
      ).turn.id;
    } catch (e) {
      this.end(live);
      throw e;
    }
    yield* this.pump(live, request.model, signal);
  }

  /** Ends the child, every turn it was running and the bridge they were
   *  served through. Nothing survives the daemon, and a record whose
   *  probe failed starts a new one on its next use. */
  close(): void {
    for (const live of new Set(this.live.values())) this.end(live);
    this.bridge.close();
    this.configured = null;
    for (const resolve of this.pending.values()) {
      resolve({ error: { code: 0, message: 'the Codex CLI stopped' } });
    }
    this.pending.clear();
    const child = this.child;
    this.child = null;
    this.handshake = null;
    if (child?.pid) {
      // The Windows install is a chain — the command interpreter, the shim's
      // Node, then the binary — and killing its head leaves the binary
      // running, so the whole tree goes at once.
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
      } else child.kill();
    }
    // The child held the workspace as its threads' directory; the handle
    // goes with the process, which the synchronous kill has ended.
    if (this.workspace) {
      rmSync(this.workspace, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
    this.workspace = null;
  }

  /** Reads one turn's stream until it ends or the model proposes a call.
   *  A proposal leaves the vendor's turn open and the caller holding the
   *  call: the gate runs it, and the caller's next request settles it. */
  private async *pump(
    live: Live,
    model: string,
    signal: AbortSignal,
  ): AsyncGenerator<ChatCompletionChunk> {
    let proposed = false;
    try {
      for await (const chunk of live.frames.read(model, signal)) {
        const call = chunk.delta.toolCalls?.[0];
        if (call) {
          // The caller now holds the turn: it gates and runs the call and
          // comes back with the result. A caller that stops instead
          // leaves the vendor's turn open, so the stop ends it.
          this.live.set(call.id, live);
          signal.addEventListener('abort', () => this.end(live), { once: true });
          proposed = true;
        }
        yield chunk;
        if (proposed) return;
      }
    } finally {
      if (!proposed) this.end(live);
    }
  }

  /** The turn a request continues, with the call it answers settled, or
   *  null when the request starts one instead. */
  private settle(messages: ChatMessage[]): Live | null {
    const last = messages[messages.length - 1];
    if (last?.role !== 'tool' || !last.toolCallId) return null;
    const live = this.live.get(last.toolCallId);
    if (!live) return null;
    this.live.delete(last.toolCallId);
    live.bridge?.settle(last.toolCallId, { text: flatten(last, this.id), isError: false });
    return live;
  }

  /** Ends one turn: its thread, its tool surface and its stream. The
   *  child survives, so the next turn needs no handshake. */
  private end(live: Live): void {
    for (const [callId, held] of this.live) if (held === live) this.live.delete(callId);
    live.release();
    live.bridge?.close();
    // A turn that already completed is interrupted harmlessly; one the
    // caller abandoned is not left running on the vendor's clock.
    if (live.turnId) {
      void this.call('turn/interrupt', { threadId: live.threadId, turnId: live.turnId }).catch(
        () => {},
      );
    }
    void this.call('thread/unsubscribe', { threadId: live.threadId }).catch(() => {});
  }

  /** The directory every thread runs in: empty, and this process's own. */
  private scratch(): string {
    this.workspace ??= mkdtempSync(join(tmpdir(), 'hearthscale-codex-'));
    return this.workspace;
  }

  /** What a thread may hold. Every MCP server and every plugin the user's
   *  own configuration carries is switched off for this thread, because
   *  the process holding the model executes nothing that Hearthscale did
   *  not gate; the turn's own tool set takes their place. */
  private confinement(bridge: TurnBridge | null): ThreadConfigOverride {
    const servers: Record<string, McpServerOverride> = {};
    for (const name of this.configured?.servers ?? []) servers[name] = { enabled: false };
    if (bridge) {
      servers[BRIDGE_NAME] = {
        command: process.execPath,
        args: [this.bridgePath],
        // The platform runs inside Electron on a user's machine, where
        // its own executable is a Node runtime only when told to be.
        env: { ...bridge.env, ELECTRON_RUN_AS_NODE: '1', ...inherited() },
        startup_timeout_sec: BRIDGE_STARTUP_SEC,
        tool_timeout_sec: BRIDGE_CALL_SEC,
      };
    }
    const plugins: Record<string, { enabled: false }> = {};
    for (const name of this.configured?.plugins ?? []) plugins[name] = { enabled: false };
    const features: Record<string, false> = {};
    for (const name of DISABLED_FEATURES) features[name] = false;
    return {
      mcp_servers: servers,
      plugins,
      apps: { _default: { enabled: false } },
      features,
      include_environment_context: false,
      include_permissions_instructions: false,
      include_collaboration_mode_instructions: false,
      include_apps_instructions: false,
    };
  }

  /** The cursor-paginated model list, whole. */
  private async models(): Promise<{ id: string; name: string }[]> {
    const rows: Model[] = [];
    let cursor: string | null = null;
    do {
      const page: ModelListResponse = await this.call<ModelListResponse>(
        'model/list',
        cursor ? { cursor } : {},
      );
      rows.push(...page.data);
      cursor = page.nextCursor;
    } while (cursor);
    return rows
      .filter((row) => !row.hidden)
      .map((row) => ({ id: row.model, name: row.displayName }));
  }

  /** Spawns the child and completes the handshake, once. Every caller
   *  waits on the same attempt. */
  private connect(): Promise<void> {
    this.handshake ??= this.open().catch((e: unknown) => {
      this.close();
      throw e;
    });
    return this.handshake;
  }

  private async open(): Promise<void> {
    const child = launch(this.bin);
    this.child = child;
    child.on('error', (e) => this.fail(e.message));
    child.on('exit', () => this.fail('the Codex CLI stopped'));
    if (child.stdout) {
      createInterface({ input: child.stdout }).on('line', (line) => this.receive(line));
    }
    const deadline = setTimeout(
      () => this.fail('the Codex CLI did not answer its handshake'),
      HANDSHAKE_DEADLINE_MS,
    );
    try {
      await this.call<InitializeResponse>('initialize', {
        clientInfo: { name: 'hearthscale', title: 'Hearthscale', version: '0.1.0' },
        capabilities: { experimentalApi: true },
      } satisfies InitializeParams);
      this.write({ jsonrpc: '2.0', method: 'initialized', params: {} });
      const read = await this.call<ConfigReadResponse>('config/read', {});
      this.configured = {
        servers: Object.keys(read.config.mcp_servers ?? {}),
        plugins: Object.keys(read.config.plugins ?? {}),
      };
    } finally {
      clearTimeout(deadline);
    }
  }

  /** Answers every waiting call and every running turn with the reason
   *  the child cannot serve them, so nothing hangs on a process that has
   *  gone, and the next use starts a fresh one. */
  private fail(message: string): void {
    this.child = null;
    this.handshake = null;
    for (const resolve of this.pending.values()) resolve({ error: { code: 0, message } });
    this.pending.clear();
    for (const watcher of [...this.watchers])
      watcher({ method: 'child/gone', params: { message } });
  }

  private receive(line: string): void {
    let message: Incoming;
    try {
      message = JSON.parse(line) as Incoming;
    } catch {
      return;
    }
    if (message.id !== undefined && message.method === undefined) {
      const resolve = this.pending.get(message.id);
      this.pending.delete(message.id);
      resolve?.(message);
      return;
    }
    if (message.id !== undefined) {
      this.answer(message.id, message.method ?? '', message.params);
      return;
    }
    for (const watcher of [...this.watchers]) watcher(message);
  }

  /** §2 rule 1: the process holding the model executes nothing. Each of
   *  the agent's approval requests is refused in the shape that request
   *  takes, and a request with no refusal shape is refused as an error.
   *  The one thing that is not refused is a call on the turn's own tool
   *  set, which Hearthscale has already gated. */
  private answer(id: number, method: string, params: unknown): void {
    if (method === 'mcpServer/elicitation/request') {
      const named = (params as { serverName?: string } | undefined)?.serverName;
      this.write({
        jsonrpc: '2.0',
        id,
        result: { action: named === BRIDGE_NAME ? 'accept' : 'decline' },
      });
      return;
    }
    const decision =
      method === 'execCommandApproval' || method === 'applyPatchApproval'
        ? { decision: { denied: { rejection: DENIAL } } }
        : method === 'item/commandExecution/requestApproval' ||
            method === 'item/fileChange/requestApproval'
          ? { decision: 'decline' }
          : null;
    if (decision) this.write({ jsonrpc: '2.0', id, result: decision });
    else this.write({ jsonrpc: '2.0', id, error: { code: -32603, message: DENIAL } });
  }

  private call<T>(method: string, params: unknown): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, (message) => {
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result as T);
      });
      this.write({ jsonrpc: '2.0', id, method, params });
    });
  }

  private write(message: unknown): void {
    this.child?.stdin?.write(JSON.stringify(message) + '\n');
  }
}

/** One turn's notifications, read as a stream of contract chunks. */
class Frames {
  private readonly queue: (ChatCompletionChunk | Error | 'end')[] = [];
  private wake: (() => void) | null = null;

  constructor(private readonly provider: string) {}

  /** A call the model made through the bridge, as the reply that closes
   *  a model call. The caller gates and runs it; the vendor's own turn
   *  stays open, waiting on the answer. */
  propose(call: ToolCall): void {
    this.push({ id: call.id, model: '', delta: { toolCalls: [call] }, finishReason: 'tool_calls' });
  }

  take(method: string, params: unknown): void {
    switch (method) {
      case 'item/agentMessage/delta': {
        const frame = params as AgentMessageDeltaNotification;
        this.push({ id: frame.itemId, model: '', delta: { content: frame.delta } });
        return;
      }
      case 'thread/tokenUsage/updated': {
        const frame = params as ThreadTokenUsageUpdatedNotification;
        this.push({
          id: frame.turnId,
          model: '',
          delta: {},
          usage: {
            promptTokens: frame.tokenUsage.last.inputTokens,
            completionTokens: frame.tokenUsage.last.outputTokens,
          },
        });
        return;
      }
      case 'turn/completed': {
        const frame = params as TurnCompletedNotification;
        if (frame.turn.error) this.push(frame.turn.error);
        else this.push({ id: frame.turn.id, model: '', delta: {}, finishReason: 'stop' });
        this.push('end');
        return;
      }
      case 'error': {
        const frame = params as ErrorNotification;
        if (!frame.willRetry) {
          this.push(frame.error);
          this.push('end');
        }
        return;
      }
      case 'child/gone': {
        this.push(
          new InferenceError(
            'upstream_unavailable',
            (params as { message: string }).message,
            this.provider,
          ),
        );
        this.push('end');
        return;
      }
    }
  }

  /** Yields until the turn ends, the caller aborts, or the child has said
   *  nothing for the idle deadline. */
  async *read(model: string, signal: AbortSignal): AsyncGenerator<ChatCompletionChunk> {
    for (;;) {
      signal.throwIfAborted();
      while (this.queue.length === 0) {
        const idled = await this.idle(signal);
        signal.throwIfAborted();
        if (idled) {
          throw new InferenceError(
            'upstream_unavailable',
            'the Codex CLI stopped responding',
            this.provider,
          );
        }
      }
      const next = this.queue.shift()!;
      if (next === 'end') return;
      if (next instanceof Error) throw next;
      yield { ...next, model };
    }
  }

  /** Waits for the next frame; true when the deadline came first. */
  private idle(signal: AbortSignal): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => finish(true), IDLE_DEADLINE_MS);
      const finish = (idled: boolean) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
        this.wake = null;
        resolve(idled);
      };
      const abort = () => finish(false);
      signal.addEventListener('abort', abort, { once: true });
      this.wake = () => finish(false);
    });
  }

  private push(item: ChatCompletionChunk | TurnError | Error | 'end'): void {
    this.queue.push(
      item === 'end' || item instanceof Error
        ? item
        : 'message' in item
          ? new InferenceError(code(item.codexErrorInfo), item.message, this.provider)
          : item,
    );
    this.wake?.();
  }
}

function code(info: CodexErrorInfo | null): InferenceErrorCode {
  if (info === null) return 'engine_failed';
  if (typeof info !== 'string') return 'upstream_unavailable';
  switch (info) {
    case 'contextWindowExceeded':
      return 'context_overflow';
    case 'unauthorized':
      return 'upstream_auth';
    case 'usageLimitExceeded':
    case 'rateLimitExceeded':
    case 'sessionBudgetExceeded':
      return 'upstream_rate_limit';
    case 'serverOverloaded':
      return 'upstream_unavailable';
    default:
      return 'engine_failed';
  }
}

/** The account line the Providers row draws. Only a ChatGPT account has
 *  one: an API key and a Bedrock role name no person. */
function named(account: Account): { email: string; plan: string } | undefined {
  if (account.type !== 'chatgpt' || !account.email) return undefined;
  return { email: account.email, plan: account.planType };
}

/** A model view as a Codex thread takes it: the system prompt as the
 *  thread's base instructions, everything before the newest message
 *  as Responses API history, and that message as the turn's input. A
 *  tool round already in the view is history in the same vocabulary, so
 *  a session that ran tools carries them into its next turn. */
function split(
  messages: ChatMessage[],
  provider: string,
): { instructions: string; history: unknown[]; prompt: string } {
  const last = messages[messages.length - 1];
  if (last?.role !== 'user') {
    throw new InferenceError('engine_failed', 'a Codex turn starts from a message', provider);
  }
  const instructions: string[] = [];
  const history: unknown[] = [];
  for (const message of messages.slice(0, -1)) {
    const text = flatten(message, provider);
    if (message.role === 'system') {
      instructions.push(text);
      continue;
    }
    if (message.role === 'tool') {
      history.push({ type: 'function_call_output', call_id: message.toolCallId, output: text });
      continue;
    }
    if (text) {
      history.push({
        type: 'message',
        role: message.role,
        content: [{ type: message.role === 'user' ? 'input_text' : 'output_text', text }],
      });
    }
    for (const call of message.toolCalls ?? []) {
      history.push({
        type: 'function_call',
        call_id: call.id,
        name: call.name,
        arguments: call.arguments,
      });
    }
  }
  return {
    instructions: instructions.join('\n\n'),
    history,
    prompt: flatten(last, provider),
  };
}

/** A message's text. A Codex card reads no images, so the view it is
 *  built from carries none. */
function flatten(message: ChatMessage, provider: string): string {
  if (typeof message.content === 'string') return message.content;
  return message.content
    .map((part) => {
      if (part.type !== 'text') {
        throw new InferenceError('engine_failed', 'a Codex turn takes no image parts', provider);
      }
      return part.text;
    })
    .join('');
}

/** Starts the resolved binary. A Windows install is a `.cmd` shim, which
 *  `child_process.spawn` refuses to start on its own, so the shim runs
 *  under the command interpreter it is written for — still an absolute
 *  path, never a bare name. */
function launch(bin: string): ChildProcess {
  const args = ['app-server'];
  if (/\.(cmd|bat)$/i.test(bin)) {
    return spawn(
      process.env.ComSpec ?? 'cmd.exe',
      ['/d', '/s', '/c', `"${bin}" ${args.join(' ')}`],
      {
        stdio: ['pipe', 'pipe', 'ignore'],
        windowsVerbatimArguments: true,
        windowsHide: true,
        cwd: tmpdir(),
      },
    );
  }
  return spawn(bin, args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, cwd: tmpdir() });
}
