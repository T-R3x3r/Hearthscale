/**
 * An app's tools as the dispatcher runs them: the manifest's declaration
 * is the definition, the consented flags and the schemas, and the body
 * runs in the app's host, bound to the host instance that took the call.
 */
import type { Manifest, ToolAnswer, ToolDeclaration } from '@hearthscale/contract';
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

/** What in a host's answer falls outside the closed content union, or
 *  null when it all fits. */
function misfit(answer: ToolAnswer): string | null {
  for (const [i, part] of (answer.content as unknown[]).entries()) {
    const p = (part ?? {}) as Record<string, unknown>;
    const fits =
      (p.kind === 'text' && typeof p.text === 'string') ||
      (p.kind === 'asset' && typeof p.asset === 'string' && typeof p.mediaType === 'string') ||
      (p.kind === 'resource_link' && typeof p.uri === 'string');
    if (!fits) return `content part ${i}, which is not text, an asset or a resource link`;
  }
  const structured: unknown = answer.structured;
  if (
    structured !== undefined &&
    (typeof structured !== 'object' || !structured || Array.isArray(structured))
  )
    return 'a structured result that is not one object';
  return null;
}

/** One declared tool of an app, run in that app's host. */
export function appTool(
  app: { id: string; name: string },
  declared: ToolDeclaration,
  hosts: HostSupervisor,
): CoreTool {
  return {
    definition: {
      name: declared.name,
      description: declared.description,
      parameters: declared.input,
    },
    title: declared.title,
    label: {
      title: declared.title,
      ...(declared.icon && { icon: declared.icon }),
      source: { kind: 'app', ...app },
    },
    mutating: declared.mutating,
    outbound: declared.outbound,
    target: () => null,
    executor: () => hosts.instanceOf(app.id),
    declared: declared.output ? { output: declared.output } : {},
    async body(args, run) {
      const answer = await hosts.execute(
        app.id,
        declared,
        args,
        run.context,
        run.signal,
        run.onUpdate,
      );
      if (answer.usage) run.charge(answer.usage);
      const problem = misfit(answer);
      if (problem) throw new Error(`refused: ${app.id} answered ${problem}`);
      const view = answerView(answer.view, declared.view, app.id);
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
  return (manifest.tools ?? []).map((declared) =>
    appTool({ id: app, name: manifest.name }, declared, hosts),
  );
}
