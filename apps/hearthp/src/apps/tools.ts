/**
 * An app's own tools as the loop sees them: the manifest's declaration is
 * the definition and the consented flags, and the body runs in the app's
 * host, bound to the host instance that took the call.
 */
import type { Manifest } from '@hearthscale/contract';
import type { CoreTool } from '../tools/types.ts';
import type { HostSupervisor } from './hosts.ts';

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
      return answer.content;
    },
  }));
}
