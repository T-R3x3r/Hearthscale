/**
 * Helpers: the sessions an agent starts with `spawn_agent` and steers with
 * `message_agent`, `wait_agents` and `stop_agent`. A helper runs in a
 * session of its own under the calling app, with its own agent definition,
 * tools and prompt, and sees only its task and the messages its parent
 * sends, never the parent's history. It is counted against the parent's
 * budget and lives under the root's authority scope: the reviewer reads the
 * root's own instructions, the root's grants cover it, and its cards are
 * drawn in the root conversation. A helper starts no helpers of its own,
 * and a conversation keeps four open at most; `stop_agent` closes one.
 *
 * `finish` answers a typed result: a session whose agent declares one, and
 * which a parent or an app started, records the value it is called with.
 */
import type { AgentDefinition, Entry, PrincipalRef, Structured } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { SessionStore } from './store/store.ts';
import type { CoreTool, ToolRun } from '../tools/types.ts';

/** The most helpers a conversation keeps open. */
const OPEN_HELPERS = 4;
const WAIT_DEFAULT_S = 30;
const WAIT_MAX_S = 3_600;

/** What `spawn_agent` answers as its structured result. */
const STARTED = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'The id the other helper tools take' },
    title: { type: 'string' },
  },
  required: ['id', 'title'],
};

/** What `wait_agents` answers as its structured result. */
const WAITED = {
  type: 'object',
  properties: {
    helpers: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          state: {
            type: 'string',
            description:
              'working, waiting for the person, finished, ended with its reason, or closed',
          },
          text: { type: 'string', description: 'Its final answer, once it ended' },
          result: {
            type: 'object',
            description: 'The result it answered through finish, once it ended',
          },
        },
        required: ['id', 'title', 'state'],
      },
    },
  },
  required: ['helpers'],
};

/** How a helper's last turn ended, with its answer. */
export interface HelperEnd {
  turn: string;
  stopReason: string;
  text: string;
  result?: Structured;
}

/** What the helper tools need of the turn runner. */
interface HelperTurns {
  post(
    sessionId: string,
    message: { parts: { kind: 'text'; text: string }[]; by: PrincipalRef; origin: 'agent' },
  ): Promise<'started' | 'queued'>;
  wait(sessionId: string): Promise<HelperEnd>;
  stop(sessionId: string): Promise<void>;
  isRunning(sessionId: string): boolean;
}

export interface HelperDeps {
  store: SessionStore;
  apps: AppCatalogue;
  turns: HelperTurns;
  /** The named agents the session's app declares, by key. */
  agents: Record<string, AgentDefinition>;
  /** Tells the attached surfaces about an entry a tool wrote. */
  emitEntry(entry: Entry): void;
}

/** The `agent` property: the declared keys as an enum, one line per agent
 *  with its name and description; absent for an app that declares none. */
function agentProperty(agents: Record<string, AgentDefinition>): Record<string, unknown> {
  const keys = Object.keys(agents);
  if (keys.length === 0) return {};
  const lines = keys.map((key) => {
    const agent = agents[key]!;
    return `- ${key}: ${agent.name}.${agent.description ? ` ${agent.description}` : ''}`;
  });
  return {
    agent: {
      type: 'string',
      enum: keys,
      description: [
        'The helper that does the task. Without it, the task runs on an agent like you.',
        ...lines,
      ].join('\n'),
    },
  };
}

const idOf = (args: Record<string, unknown>, key: string): string => {
  const value = args[key];
  if (typeof value !== 'string' || !value.trim()) throw new Error(`"${key}" is required`);
  return value.trim();
};

export function helperTools(deps: HelperDeps): CoreTool[] {
  const keys = Object.keys(deps.agents);
  const { store, turns } = deps;

  /** Whether a helper was closed by its parent. */
  const closed = async (id: string) =>
    ((await store.entries(id)) ?? []).some((e) => e.type === 'session.closed');

  /** A helper of the calling conversation, by its id, or the refusal. */
  const helperOf = (run: ToolRun, id: string) => {
    const summary = store.summary(id);
    if (!summary || summary.spawnedBy !== run.context.session) {
      throw new Error(`there is no helper ${id} of this conversation`);
    }
    return summary;
  };

  /** A helper's state and answer, in words and as a value. */
  const report = async (run: ToolRun, id: string) => {
    const summary = helperOf(run, id);
    const base = { id, title: summary.title };
    if (await closed(id)) return { ...base, state: 'closed' };
    if (summary.status === 'requires_action') return { ...base, state: 'waiting for the person' };
    if (turns.isRunning(id)) return { ...base, state: 'working' };
    const end = await turns.wait(id);
    return {
      ...base,
      state: end.stopReason === 'end_turn' ? 'finished' : `ended: ${end.stopReason}`,
      text: end.text,
      ...(end.result && { result: end.result }),
    };
  };

  /** Starts one helper: counts the open ones, creates its session and
   *  posts its task. */
  const startHelper = async (run: ToolRun, name: string, task: string, title: string) => {
    const parentId = run.context.session;
    if (!parentId) throw new Error('a helper starts inside a conversation');
    const open = [];
    for (const helper of [
      ...store.list({ spawnedBy: parentId }),
      ...store.list({ spawnedBy: parentId, archived: true }),
    ]) {
      if (!(await closed(helper.id))) open.push(helper);
    }
    if (open.length >= OPEN_HELPERS) {
      throw new Error(
        `refused: this conversation has ${OPEN_HELPERS} open helpers, the most it keeps; close one with stop_agent`,
      );
    }
    const agent = deps.apps.agentOf(run.app, name);
    if (typeof agent === 'string') throw new Error(agent);
    const parent = await store.open(parentId);
    if (!parent) throw new Error(`no session ${parentId}`);
    const by: PrincipalRef = { kind: 'app', id: run.app };
    const id = await store.create({
      app: run.app,
      appVersion: agent.version,
      agent: name,
      budget: agent.agent.budget ?? {},
      spawnedBy: { session: parentId, callId: run.context.call, parentLeaf: parent.leaf },
      authoritySession: parent.created.authoritySession,
      by,
      origin: 'agent',
    });
    deps.emitEntry(
      await store.append(id, { type: 'session.title', title }, { by, origin: 'agent' }),
    );
    await turns.post(id, { parts: [{ kind: 'text', text: task }], by, origin: 'agent' });
    return id;
  };
  // Helpers start one after another, so several started together cannot
  // pass the limit.
  let starting: Promise<unknown> = Promise.resolve();

  const spawn: CoreTool = {
    title: 'Start a helper',
    definition: {
      name: 'spawn_agent',
      description: `Starts a helper that works on a task in a session of its own, with its own tools, and answers its id at once while it works; several run at the same time. It sees only the task and your messages, never this conversation. Read its answer with wait_agents, steer it with message_agent, close it with stop_agent; ${OPEN_HELPERS} may be open at once.${keys.length > 0 ? ' Name the helper that fits the task in "agent".' : ''}`,
      parameters: {
        type: 'object',
        properties: {
          ...agentProperty(deps.agents),
          task: { type: 'string', description: 'The task, complete in itself' },
          title: { type: 'string', description: 'A short title for the helper' },
        },
        required: ['task'],
      },
    },
    declared: { output: STARTED },
    mutating: false,
    outbound: false,
    target: () => null,
    async body(args, run) {
      const task = idOf(args, 'task');
      const name = typeof args.agent === 'string' && args.agent ? args.agent : 'agent';
      if (name !== 'agent' && !keys.includes(name)) {
        throw new Error(
          keys.length
            ? `no agent is named "${name}"; the agents are: ${keys.join(', ')}`
            : 'this app has no other agents; leave "agent" out',
        );
      }
      const title = (
        typeof args.title === 'string' && args.title.trim() ? args.title.trim() : task
      ).slice(0, 200);
      const started = starting.then(() => startHelper(run, name, task, title));
      starting = started.catch(() => {});
      const id = await started;
      return {
        content: [
          {
            kind: 'text',
            text: `Started helper ${id} ("${title}"). It works on its own; read its answer with wait_agents.`,
          },
        ],
        structured: { id, title },
      };
    },
  };

  const message: CoreTool = {
    title: 'Message a helper',
    definition: {
      name: 'message_agent',
      description:
        'Sends a message to one of your helpers: a working helper reads it during its turn, an idle one starts a turn on it. With interrupt, its running turn stops and a new one starts with the message.',
      parameters: {
        type: 'object',
        properties: {
          agent_id: { type: 'string', description: 'The id spawn_agent answered' },
          message: { type: 'string', description: 'The message' },
          interrupt: { type: 'boolean', description: 'Stop its running turn first' },
        },
        required: ['agent_id', 'message'],
      },
    },
    mutating: false,
    outbound: false,
    target: () => null,
    async body(args, run) {
      const id = idOf(args, 'agent_id');
      const text = idOf(args, 'message');
      helperOf(run, id);
      if (await closed(id)) throw new Error(`helper ${id} is closed and takes no more messages`);
      const by: PrincipalRef = { kind: 'app', id: run.app };
      const interrupted = args.interrupt === true && turns.isRunning(id);
      if (interrupted) await turns.stop(id);
      const how = await turns.post(id, { parts: [{ kind: 'text', text }], by, origin: 'agent' });
      return [
        {
          kind: 'text',
          text: interrupted
            ? `Stopped helper ${id}'s turn and started a new one with the message.`
            : how === 'queued'
              ? `Helper ${id} reads the message during its running turn.`
              : `Helper ${id} started a turn on the message.`,
        },
      ];
    },
  };

  const wait: CoreTool = {
    title: 'Wait for helpers',
    definition: {
      name: 'wait_agents',
      description:
        "Waits until the named helpers have ended their turns, at most timeout_s seconds, and answers each one's state and, for each that ended, its final answer or its result.",
      parameters: {
        type: 'object',
        properties: {
          ids: { type: 'array', items: { type: 'string' }, description: 'The helpers’ ids' },
          timeout_s: {
            type: 'number',
            description: `Seconds to wait at most (default ${WAIT_DEFAULT_S}, at most ${WAIT_MAX_S})`,
          },
        },
        required: ['ids'],
      },
    },
    declared: { output: WAITED },
    mutating: false,
    outbound: false,
    target: () => null,
    async body(args, run) {
      const ids = Array.isArray(args.ids)
        ? args.ids.filter((i): i is string => typeof i === 'string' && i.trim() !== '')
        : [];
      if (ids.length === 0) throw new Error('"ids" names at least one helper');
      for (const id of ids) helperOf(run, id);
      const seconds = typeof args.timeout_s === 'number' ? args.timeout_s : WAIT_DEFAULT_S;
      const ms = Math.min(Math.max(0, seconds), WAIT_MAX_S) * 1000;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(done, ms);
        run.signal.addEventListener('abort', done, { once: true });
        function done() {
          clearTimeout(timer);
          run.signal.removeEventListener('abort', done);
          resolve();
        }
        void Promise.all(ids.filter((id) => turns.isRunning(id)).map((id) => turns.wait(id))).then(
          done,
          done,
        );
      });
      const helpers = await Promise.all(ids.map((id) => report(run, id)));
      const text = helpers
        .map((h) =>
          [
            `Helper ${h.id} ("${h.title}"): ${h.state}.`,
            ...('result' in h && h.result ? [`Its result: ${JSON.stringify(h.result)}`] : []),
            ...('text' in h && h.text && !('result' in h && h.result)
              ? [`Its answer:\n${h.text}`]
              : []),
          ].join('\n'),
        )
        .join('\n\n');
      return { content: [{ kind: 'text', text }], structured: { helpers } };
    },
  };

  const stop: CoreTool = {
    title: 'Stop a helper',
    definition: {
      name: 'stop_agent',
      description:
        'Stops one of your helpers and closes it: its running turn ends, and it takes no more messages.',
      parameters: {
        type: 'object',
        properties: {
          agent_id: { type: 'string', description: 'The id spawn_agent answered' },
        },
        required: ['agent_id'],
      },
    },
    mutating: false,
    outbound: false,
    target: () => null,
    async body(args, run) {
      const id = idOf(args, 'agent_id');
      helperOf(run, id);
      await turns.stop(id);
      if (!(await closed(id))) {
        deps.emitEntry(
          await store.append(
            id,
            { type: 'session.closed' },
            { by: { kind: 'app', id: run.app }, origin: 'agent' },
          ),
        );
      }
      return [{ kind: 'text', text: `Stopped and closed helper ${id}.` }];
    },
  };

  return [spawn, message, wait, stop];
}

/** The tool through which a session asked for a result answers it: its
 *  input is the agent's result schema, which the dispatcher checks, and a
 *  valid call records the value and ends the turn. */
export function finishTool(
  schema: Record<string, unknown>,
  store: SessionStore,
  emitEntry: (entry: Entry) => void,
): CoreTool {
  return {
    title: 'Finish with a result',
    definition: {
      name: 'finish',
      description:
        'Ends your turn with your result, which whoever started this conversation receives. Call it once the task is done, with the result in the shape its input asks for.',
      parameters: schema,
    },
    declared: {},
    mutating: false,
    outbound: false,
    target: () => null,
    async body(args, run) {
      const session = run.context.session;
      const turn = run.context.turn;
      if (!session || !turn) throw new Error('finish ends a turn of a conversation');
      emitEntry(
        await store.append(
          session,
          { type: 'session.result', turn, result: args },
          { by: { kind: 'core' }, origin: 'agent' },
        ),
      );
      return [{ kind: 'text', text: 'The result is recorded; the turn ends.' }];
    },
  };
}
