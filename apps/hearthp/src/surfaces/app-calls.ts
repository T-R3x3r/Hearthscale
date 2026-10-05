/**
 * The calls the shell makes of an app's own tools for the app's screens:
 * a quick action of its rail button, a button of its settings, the search
 * behind the composer's `@` list. Each is the person's act outside any
 * conversation, on the dispatcher's one path with its consent, and names
 * a tool by the manifest's own field, which the manifest's checks allow
 * the host to call. `POST /apps/:id/quick-actions/:index` runs a quick
 * action.
 */
import { Hono } from 'hono';
import type { AppCallResult } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { HostSupervisor } from '../apps/hosts.ts';
import { appTool } from '../apps/tools.ts';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { Dispatcher, Settled } from '../harness/dispatch.ts';

interface AppCallsOptions {
  apps: AppCatalogue;
  hosts: HostSupervisor;
  dispatcher: Dispatcher;
}

/** The words of a settled call. */
export function settledWords(settled: Settled): string {
  return settled.content.map((part) => (part.kind === 'text' ? part.text : '')).join('\n');
}

export class AppCalls {
  constructor(private readonly options: AppCallsOptions) {}

  /** Runs one of an app's tools as the person's act, labelled by the
   *  control that started it: one its backend declares, or one an MCP
   *  server of the app serves under that name; refused while the app
   *  cannot run, or while the tool cannot be called. A consent fact
   *  `given` that the person accepted for the app lets the call run at
   *  every level. */
  async call(
    app: string,
    tool: string,
    input: Record<string, unknown>,
    act: { label: string; signal: AbortSignal; given?: string },
  ): Promise<Settled> {
    const { apps, hosts, dispatcher } = this.options;
    const refused = apps.runnable(app);
    if (refused) throw new Refusal('refused', refused);
    const manifest = apps.manifest(app)!;
    const given = act.given;
    const invocation = {
      ...dispatcher.root(app, 'surface', act.signal),
      activation: { label: act.label },
      ...(given && apps.record(app)?.facts?.includes(given) && { given }),
    };
    const declared = manifest.tools?.find((t) => t.name === tool);
    if (declared) {
      const own = appTool({ id: app, name: manifest.name }, declared, hosts);
      return dispatcher.call(invocation, own, input, JSON.stringify(input));
    }
    const served = dispatcher.resolve(invocation, `${app}_${tool}`);
    if (typeof served === 'string') throw new Refusal('unavailable', served);
    if (served.source !== app) {
      throw new Refusal('not-found', `${manifest.name} offers no tool "${tool}"`);
    }
    return dispatcher.call(invocation, served, input, JSON.stringify(input));
  }

  /** A call's answer to the window, or its refusal in its own words. */
  async answer(
    app: string,
    tool: string,
    input: Record<string, unknown>,
    act: { label: string; signal: AbortSignal },
  ): Promise<AppCallResult> {
    const settled = await this.call(app, tool, input, act);
    if (settled.isError) throw new Refusal('refused', settledWords(settled));
    return {
      content: settled.content,
      ...(settled.structured && { structured: settled.structured }),
      ...(settled.view && { view: settled.view }),
    };
  }
}

/** `POST /apps/:id/quick-actions/:index`: the quick action at that place
 *  on the app's rail surface, with the arguments the manifest gives it. */
export function appCallRoutes(calls: AppCalls, apps: AppCatalogue): Hono<{ Variables: Variables }> {
  const app = new Hono<{ Variables: Variables }>();
  app.post('/:id/quick-actions/:index', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    const manifest = apps.manifest(id);
    if (!manifest) throw new Refusal('not-found', `no app "${id}"`);
    const index = c.req.param('index');
    const rail = manifest.surfaces?.find((s) => s.placements.includes('rail'));
    const action = /^\d+$/.test(index) ? rail?.quickActions?.[Number(index)] : undefined;
    if (!action) throw new Refusal('not-found', `${manifest.name} has no quick action ${index}`);
    return c.json(
      await calls.answer(id, action.tool, action.args ?? {}, {
        label: action.title,
        signal: c.req.raw.signal,
      }),
    );
  });
  return app;
}
