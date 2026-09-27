/**
 * An app's tools as the dispatcher runs them: the manifest's declaration
 * is the definition, the consented flags and the schemas, and the body
 * runs in the app's host, bound to the host instance that took the call.
 */
import type { Manifest, ToolDeclaration } from '@hearthscale/contract';
import type { CoreTool } from '../tools/types.ts';
import type { HostSupervisor } from './hosts.ts';

/** The view that renders one answer of a tool: the one the tool
 *  declares, which the answer may name again. An answer that names
 *  another view shows none, so a card never shows less than the result
 *  renders through. */
function answerView(
  named: string | undefined,
  declared: string | undefined,
  app: string,
): { app: string; id: string } | undefined {
  if (declared === undefined || (named !== undefined && named !== declared)) return undefined;
  return { app, id: declared };
}

/** One declared tool of an app, run in that app's host. */
export function appTool(app: string, declared: ToolDeclaration, hosts: HostSupervisor): CoreTool {
  return {
    definition: {
      name: declared.name,
      description: declared.description,
      parameters: declared.input,
    },
    title: declared.title,
    mutating: declared.mutating,
    outbound: declared.outbound,
    target: () => null,
    executor: () => hosts.instanceOf(app),
    declared: declared.output ? { output: declared.output } : {},
    async body(args, run) {
      const answer = await hosts.execute(
        app,
        declared,
        args,
        run.context,
        run.signal,
        run.onUpdate,
      );
      if (answer.usage) run.charge(answer.usage);
      const view = answerView(answer.view, declared.view, app);
      return {
        content: answer.content,
        ...(answer.structured && { structured: answer.structured }),
        ...(view && { view }),
      };
    },
  };
}

/** Every tool an app declares, for its own agent. */
export function appTools(app: string, manifest: Manifest, hosts: HostSupervisor): CoreTool[] {
  return (manifest.tools ?? []).map((declared) => appTool(app, declared, hosts));
}
