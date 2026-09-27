/**
 * `exec` and `exec_wait`: a program that calls the agent's tools and
 * answers only what it chose to show, and the collection of one that runs
 * on past its answer. The description of `exec` names the agent's own
 * tools with their signatures, so it stays the same for a conversation.
 */
import { sampleArguments, signatureOf } from '../capabilities/index.ts';
import type { Programs } from '../harness/programs.ts';
import { numberArg, stringArg, type CoreTool } from './types.ts';

const YIELD_DEFAULT_S = 10;
const YIELD_MAX_S = 30;
const OUTPUT_DEFAULT = 10_000;

/** The tools a program never calls: itself, its collection, the question
 *  to the person, the typed end and the bridge, whose tools a program
 *  calls by name. */
export const NOT_FROM_PROGRAMS = new Set([
  'exec',
  'exec_wait',
  'ask',
  'finish',
  'tool_search',
  'tool_call',
  'tool_describe',
]);

export interface ProgramToolDeps {
  programs: Programs;
  /** The tools the agent carries, which a program may call. */
  tools(): CoreTool[];
  /** The names of the other apps' and connectors' tools the agent's app
   *  can call now. */
  found(app: string): string[];
}

const yieldOf = (args: Record<string, unknown>) =>
  Math.min(Math.max(0, numberArg(args, 'yield_s') ?? YIELD_DEFAULT_S), YIELD_MAX_S) * 1000;
const outputOf = (args: Record<string, unknown>) =>
  Math.max(200, numberArg(args, 'max_output') ?? OUTPUT_DEFAULT);

/** What a program may call, of the tools an agent carries. */
function callable(tools: CoreTool[]): CoreTool[] {
  return tools.filter((t) => !NOT_FROM_PROGRAMS.has(t.definition.name));
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** A program that calls the first tool that changes nothing and takes
 *  arguments. */
function example(own: CoreTool[]): string[] {
  const tool = own.find(
    (t) =>
      !t.mutating &&
      IDENTIFIER.test(t.definition.name) &&
      Object.keys(sampleArguments(t.definition.parameters)).length > 0,
  );
  if (!tool) return [];
  const args = JSON.stringify(sampleArguments(tool.definition.parameters));
  return [
    'Example:',
    `const r = await tools.${tool.definition.name}(${args});`,
    'text(r.text.slice(0, 500));',
  ];
}

function description(own: CoreTool[]): string {
  const signatures = own.map((t) => signatureOf(t.definition.name, t.definition.parameters));
  return [
    'Runs a JavaScript program that calls your tools and answers only what the program writes with text(). One program replaces a chain of calls: use it when a task needs many calls, results you only need a part of, or steps that depend on each other.',
    "The program runs in a bare JavaScript engine, not in Node: there is no require, import, fs, process, console or timer. It reaches files, commands and everything else only through the global `tools`, one async function per tool: it takes one object of the tool's arguments and resolves to { text, structured, assets }, where text is the result as you would read it; a refused or failed call rejects with the reason. Top-level await works.",
    'text(value) adds to the answer, picture(assetId) shows a picture, and store(key, value) and load(key) keep JSON values between programs of this conversation.',
    `Your tools: ${signatures.join('; ')}. A tool of the listing, or one tool_search found, is tools["<its name>"].`,
    'A program still running after yield_s seconds answers with its cell number and keeps running; collect it with exec_wait.',
    ...example(own),
  ].join('\n');
}

export function programTools(deps: ProgramToolDeps, own: CoreTool[]): CoreTool[] {
  const exec: CoreTool = {
    title: 'Run a program',
    definition: {
      name: 'exec',
      description: description(callable(own)),
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'The JavaScript program' },
          yield_s: {
            type: 'number',
            description: `Seconds to wait for the end before answering with the output so far (default ${YIELD_DEFAULT_S}, at most ${YIELD_MAX_S})`,
          },
          max_output: {
            type: 'number',
            description: `The most characters of output one answer carries (default ${OUTPUT_DEFAULT})`,
          },
        },
        required: ['code'],
      },
    },
    mutating: false,
    outbound: false,
    target: () => null,
    async body(args, run) {
      const code = stringArg(args, 'code');
      const tools = callable(deps.tools());
      const names = [...new Set([...tools.map((t) => t.definition.name), ...deps.found(run.app)])];
      const cell = await deps.programs.start(run, code, tools, names);
      // A stop of the turn while the program is being waited for stops it.
      const stop = () => void deps.programs.stop(cell, 'stopped with the turn');
      run.signal.addEventListener('abort', stop, { once: true });
      try {
        return await deps.programs.answer(cell, yieldOf(args), outputOf(args), run.signal);
      } finally {
        run.signal.removeEventListener('abort', stop);
      }
    },
  };
  const wait: CoreTool = {
    title: 'Collect a program',
    definition: {
      name: 'exec_wait',
      description:
        'Collects a program that runs on as a cell: answers its output since the last answer, or its end. stop ends it first.',
      parameters: {
        type: 'object',
        properties: {
          cell: { type: 'number', description: 'The cell number exec answered' },
          yield_s: {
            type: 'number',
            description: `Seconds to wait for the end (default ${YIELD_DEFAULT_S}, at most ${YIELD_MAX_S})`,
          },
          stop: { type: 'boolean', description: 'Stop the program' },
          max_output: {
            type: 'number',
            description: `The most characters of output the answer carries (default ${OUTPUT_DEFAULT})`,
          },
        },
        required: ['cell'],
      },
    },
    mutating: false,
    outbound: false,
    target: () => null,
    async body(args, run) {
      const id = numberArg(args, 'cell');
      if (id === undefined) throw new Error('"cell" is required');
      const session = run.context.session!;
      const cell = deps.programs.cellOf(session, id);
      if (!cell) {
        const ended = await deps.programs.ended(session, id);
        if (!ended) throw new Error(`there is no program ${id} in this conversation`);
        return [{ kind: 'text', text: ended }];
      }
      if (args.stop === true) await deps.programs.stop(cell, 'stopped by the agent');
      return deps.programs.answer(cell, yieldOf(args), outputOf(args), run.signal);
    },
  };
  return [exec, wait];
}
