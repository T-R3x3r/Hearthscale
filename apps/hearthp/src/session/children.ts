/**
 * Children: the `delegate` tool. A child runs in a session of its own
 * under the calling app, with its own agent definition, tools and prompt,
 * and sees only the task and the optional context, never the parent's
 * history. It is counted against the parent's budget and lives under the
 * root's authority scope: the reviewer reads the root's own instructions,
 * the root's grants cover the child, and the child's cards are drawn in
 * the root conversation. The tool returns when the child ends, so several
 * delegates proposed in one message run at once under the loop's
 * concurrency rule.
 */
import type { AgentDefinition, Content, Entry, PrincipalRef } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { fenced } from './prompt.ts';
import type { SessionStore } from './store/store.ts';
import type { CoreTool } from '../tools/types.ts';
import { text } from '../tools/types.ts';

/** The turns a child needs of the runner: a start, a wait, a stop. */
interface ChildTurns {
  post(
    sessionId: string,
    message: { parts: { kind: 'text'; text: string }[]; by: PrincipalRef; origin: 'agent' },
  ): Promise<'started' | 'queued'>;
  wait(sessionId: string): Promise<{ turn: string; stopReason: string; text: string }>;
  stop(sessionId: string): Promise<void>;
}

export interface ChildrenDeps {
  store: SessionStore;
  apps: AppCatalogue;
  turns: ChildTurns;
  /** The named agents the session's app declares, by key. */
  agents: Record<string, AgentDefinition>;
  /** Tells the attached surfaces about an entry the tool wrote. */
  emitEntry(entry: Entry): void;
}

const DESCRIPTION =
  'Hands one task to a child agent that works in its own session with its own tools and answers when done; you see only its final answer. Several delegate calls in one message run at the same time. Use it for a self-contained piece of work.';

/** The `agent` property: the declared keys as an enum, one line per helper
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
        'The helper that runs the task. Without it, the task runs on an agent like you.',
        ...lines,
      ].join('\n'),
    },
  };
}

export function delegateTool(deps: ChildrenDeps): CoreTool {
  const keys = Object.keys(deps.agents);
  return {
    title: 'Hand a task to a helper',
    definition: {
      name: 'delegate',
      description:
        keys.length > 0
          ? `${DESCRIPTION} Name the helper that fits the task in "agent".`
          : DESCRIPTION,
      parameters: {
        type: 'object',
        properties: {
          message: { type: 'string', description: 'The task, complete in itself.' },
          ...agentProperty(deps.agents),
          title: { type: 'string', description: 'A short title for the child session.' },
          context: {
            type: 'string',
            description: 'Facts the child needs that the task does not say.',
          },
        },
        required: ['message'],
      },
    },
    mutating: false,
    outbound: false,
    target: () => null,
    async body(args, run) {
      const message = typeof args.message === 'string' ? args.message.trim() : '';
      if (!message) throw new Error('"message" is required');
      const name = typeof args.agent === 'string' && args.agent ? args.agent : 'agent';
      if (name !== 'agent' && !keys.includes(name)) {
        throw new Error(
          keys.length
            ? `no agent is named "${name}"; the agents are: ${keys.join(', ')}`
            : 'this app has no other agents; leave "agent" out',
        );
      }
      const parentId = run.context.session;
      const callId = run.context.call;
      if (!parentId || !callId) throw new Error('delegate runs inside a session');
      const agent = deps.apps.agentOf(run.app, name);
      if (typeof agent === 'string') throw new Error(agent);
      const parent = await deps.store.open(parentId);
      if (!parent) throw new Error(`no session ${parentId}`);
      const by: PrincipalRef = { kind: 'app', id: run.app };
      const childId = await deps.store.create({
        app: run.app,
        appVersion: agent.version,
        agent: name,
        budget: agent.agent.budget ?? {},
        spawnedBy: { session: parentId, callId, parentLeaf: parent.leaf },
        authoritySession: parent.created.authoritySession,
        by,
        origin: 'agent',
      });
      const title =
        typeof args.title === 'string' && args.title.trim() ? args.title.trim() : message;
      deps.emitEntry(
        await deps.store.append(
          childId,
          { type: 'session.title', title: title.slice(0, 200) },
          { by, origin: 'agent' },
        ),
      );
      const context =
        typeof args.context === 'string' && args.context.trim() ? args.context.trim() : '';
      const task = context
        ? `${message}\n\n${fenced('context from the delegating agent', context)}`
        : message;
      const stop = () => void deps.turns.stop(childId).catch(() => {});
      run.signal.addEventListener('abort', stop, { once: true });
      try {
        // The turn is active once `post` answers, so the wait that follows
        // registers before it can end.
        await deps.turns.post(childId, {
          parts: [{ kind: 'text', text: task }],
          by,
          origin: 'agent',
        });
        const end = await deps.turns.wait(childId);
        const partial = end.stopReason === 'budget';
        const content: Content[] = [
          ...text(
            end.text ||
              (end.stopReason === 'end_turn'
                ? '(the child answered nothing)'
                : `(the child ended: ${end.stopReason})`),
          ),
          { kind: 'json', json: { session: childId, partial } },
        ];
        return content;
      } finally {
        run.signal.removeEventListener('abort', stop);
      }
    },
  };
}
