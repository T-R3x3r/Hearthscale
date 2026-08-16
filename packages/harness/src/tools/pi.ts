/**
 * pi's four execution tools (read, bash, edit, write — MIT, from
 * pi-agent-core), adapted to this runtime's Tool interface. The
 * implementations are pi's own; only the permission posture is stamped on
 * here: read is silent, and bash, edit and write are mutating, so every
 * call passes the consent gate.
 */
import { randomUUID } from 'node:crypto';
import {
  NodeExecutionEnv,
  createBashTool,
  createEditTool,
  createReadTool,
  createWriteTool,
  type ExecutionToolContext,
} from '@earendil-works/pi-agent-core/node';
import type { Tool } from '../types.ts';

/** The structural face of pi's AgentHarnessTool, seen without its schema
 *  generics — the adapter needs no more than this. */
interface PiTool {
  name: string;
  description: string;
  parameters: unknown;
  prepareArguments?: (args: unknown) => unknown;
  execute(
    toolCallId: string,
    params: never,
    signal: AbortSignal | undefined,
    onUpdate: undefined,
    context: ExecutionToolContext,
  ): Promise<{ content: { type: string; text?: string }[] }>;
}

/** The tool set, executing relative to `cwd` (the user's home for the
 *  desktop app). Absolute paths reach the whole machine, per the posture. */
export function piTools(cwd: string): Tool[] {
  const context: ExecutionToolContext = { env: new NodeExecutionEnv({ cwd }) };
  return [
    adapt(createReadTool(), false, context),
    adapt(createBashTool(), true, context),
    adapt(createEditTool(), true, context),
    adapt(createWriteTool(), true, context),
  ];
}

function adapt(tool: PiTool, mutating: boolean, context: ExecutionToolContext): Tool {
  return {
    definition: {
      name: tool.name,
      description: tool.description,
      // TypeBox schemas are plain JSON Schema objects at runtime.
      parameters: tool.parameters as unknown as Record<string, unknown>,
    },
    mutating,
    async execute(args, signal) {
      const params = (tool.prepareArguments ? tool.prepareArguments(args) : args) as never;
      const result = await tool.execute(randomUUID(), params, signal, undefined, context);
      return result.content
        .map((c) => (c.type === 'text' ? c.text : '[image content]'))
        .join('\n');
    },
  };
}
