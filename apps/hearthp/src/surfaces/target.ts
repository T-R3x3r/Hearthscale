/**
 * The composer's target as a route's query names it: `session`, or,
 * before a conversation's first message, `app` and an optional `project`.
 * A realm names targets of its own app only.
 */
import type { AgentDefinition, ProjectRecord } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { Refusal, ownApp, type Caller } from '../authority/principals.ts';
import type { ProjectStore } from '../projects/projects.ts';
import type { SessionStore } from '../session/store/store.ts';

export interface TargetDeps {
  store: SessionStore;
  apps: AppCatalogue;
  projects: ProjectStore;
}

/** What a target names: the app, the agent its session runs or will run,
 *  the project it is filed in, and the session once it exists. */
export interface Target {
  app: string;
  agent: AgentDefinition;
  project: ProjectRecord | null;
  session: string | null;
}

export function targetOf(
  query: { session?: string | undefined; app?: string | undefined; project?: string | undefined },
  caller: Caller,
  deps: TargetDeps,
): Target {
  if (query.session) {
    const summary = deps.store.summary(query.session);
    if (!summary) throw new Refusal('not-found', 'no such session');
    ownApp(caller, summary.app);
    const agent = deps.apps.agentOf(summary.app, summary.agent);
    if (typeof agent === 'string') throw new Refusal('refused', agent);
    return {
      app: summary.app,
      agent: agent.agent,
      project: summary.project ? deps.projects.get(summary.project) : null,
      session: summary.id,
    };
  }
  if (!query.app)
    throw new Refusal('invalid', 'session, or app with an optional project, is required');
  ownApp(caller, query.app);
  const agent = deps.apps.agentOf(query.app);
  if (typeof agent === 'string') throw new Refusal('refused', agent);
  let project: ProjectRecord | null = null;
  if (query.project) {
    project = deps.projects.get(query.project);
    if (project?.app !== query.app) throw new Refusal('not-found', 'no such project in this app');
  }
  return { app: query.app, agent: agent.agent, project, session: null };
}
