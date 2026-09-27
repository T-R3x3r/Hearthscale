/**
 * An app's own tools as the loop sees them: the manifest's declaration is
 * the definition and the consented flags, and the body runs in the app's
 * host, bound to the host instance that took the call.
 */
import type { Manifest } from '@hearthscale/contract';
import type { CoreTool } from '../tools/types.ts';
import type { HostSupervisor } from './hosts.ts';

/** The view that renders one answer of a tool: the one the tool
 *  declares, which the answer may name again. An answer that names
 *  another view shows none, so a card never shows less than the result
 *  renders through. */
export function answerView(
  named: string | undefined,
  declared: string | undefined,
  app: string,
): { app: string; id: string } | undefined {
  if (declared === undefined || (named !== undefined && named !== declared)) return undefined;
  return { app, id: declared };
}

export function appTools(app: string, manifest: Manifest, hosts: HostSupervisor): CoreTool[] {
  return (manifest.tools ?? []).map((declared) => ({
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
      return view ? { content: answer.content, view } : answer.content;
    },
  }));
}
