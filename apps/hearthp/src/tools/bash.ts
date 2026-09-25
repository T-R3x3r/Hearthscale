/**
 * The `bash` tool: a shell command in the session's working folder,
 * always mutating. When the fence is what let the call run, it runs
 * quietly first, and a violation or the wall raises the
 * `sandbox.violation` card before the consented run starts over; a call
 * the level, the judge, the review or the person let run goes straight to
 * the consented tier, still fenced. Without a fence the command runs with
 * the person's own access, as the ladder decided. The answer is the tail
 * of the output with the exit in words; a clipped capture is kept whole
 * as an asset.
 */
import type { Content } from '@hearthscale/contract';
import type { Fence } from '../env/fence.ts';
import { QUIET_WALL_MS } from '../env/fence.ts';
import { findBash, run, type RunOutcome } from '../env/runs.ts';
import { outputCap, stringArg, numberArg, type CoreTool, type ToolRun } from './types.ts';

const DEFAULT_TIMEOUT_S = 120;
const MAX_TIMEOUT_S = 600;

/** What every command runs with: no pager, no colour. */
const SHELL_ENV = { NO_COLOR: '1', PAGER: 'cat', GIT_PAGER: 'cat', TERM: 'dumb' };

/** The outcome as the model reads it: the output tail, then the exit. */
async function answer(outcome: RunOutcome, timeoutS: number, run: ToolRun): Promise<Content[]> {
  const content: Content[] = [];
  let text = outcome.output;
  if (outcome.full) {
    const spilled = await run.spill(outcome.full, 'output.txt', 'text/plain');
    content.push(spilled);
    text += `\n[The whole output is kept as an asset.]`;
  }
  const status = outcome.aborted
    ? 'The command was stopped.'
    : outcome.timedOut
      ? `The command timed out after ${timeoutS} seconds and was killed.`
      : outcome.code === 0
        ? 'Exit code 0.'
        : `Exit code ${outcome.code}.`;
  content.unshift({ kind: 'text', text: text ? `${text}\n\n${status}` : status });
  if (outcome.aborted || outcome.timedOut || outcome.code !== 0) {
    throw new ToolFailure(content);
  }
  return content;
}

/** A body's failure that still carries content for the model. */
export class ToolFailure extends Error {
  constructor(readonly content: Content[]) {
    super(content.map((c) => (c.kind === 'text' ? c.text : '')).join('\n'));
    this.name = 'ToolFailure';
  }
}

export function bashTool(fence: Fence | null): CoreTool {
  return {
    definition: {
      name: 'bash',
      description: `Runs a bash command in the session's working folder and answers the tail of its output with the exit code. The default timeout is ${DEFAULT_TIMEOUT_S} seconds and the most is ${MAX_TIMEOUT_S}; a command that needs more must be split. Prefer read, grep and find for files.`,
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'The bash command' },
          timeout: {
            type: 'number',
            description: `Seconds before the command is killed (default ${DEFAULT_TIMEOUT_S}, at most ${MAX_TIMEOUT_S})`,
          },
        },
        required: ['command'],
      },
    },
    mutating: true,
    outbound: true,
    target: () => null,
    async body(args, ctx) {
      const command = stringArg(args, 'command');
      const timeoutS = Math.min(
        Math.max(1, numberArg(args, 'timeout') ?? DEFAULT_TIMEOUT_S),
        MAX_TIMEOUT_S,
      );
      const maxBytes = outputCap(ctx.contextTokens);
      const base = {
        cwd: ctx.cwd,
        timeoutMs: timeoutS * 1000,
        maxBytes,
        signal: ctx.signal,
        ...(ctx.onUpdate && { onUpdate: ctx.onUpdate }),
      };
      if (!fence?.enforced()) {
        const outcome = await run({
          ...base,
          argv: [findBash(), '-c', command],
          env: { ...process.env, ...SHELL_ENV },
        });
        return answer(outcome, timeoutS, ctx);
      }
      if (ctx.decidedBy !== 'fence') {
        const wrap = await fence.wrap(command, { cwd: ctx.cwd, app: ctx.app, tier: 'consented' });
        const outcome = await run({ ...base, argv: wrap.argv, env: { ...wrap.env, ...SHELL_ENV } });
        return answer(outcome, timeoutS, ctx);
      }

      const quietWrap = await fence.wrap(command, { cwd: ctx.cwd, app: ctx.app, tier: 'quiet' });
      const quiet = await run({
        ...base,
        argv: quietWrap.argv,
        env: { ...quietWrap.env, ...SHELL_ENV },
        wallMs: QUIET_WALL_MS,
      });
      if (!quiet.wallTimedOut && !quiet.aborted && quiet.code === 0)
        return answer(quiet, timeoutS, ctx);
      if (quiet.aborted || quiet.timedOut) return answer(quiet, timeoutS, ctx);

      let facts: { paths?: string[]; hosts?: string[]; notPreChecked?: true };
      if (quiet.wallTimedOut) {
        facts = { notPreChecked: true };
      } else {
        const violations = fence.violationsFor(quietWrap.commandId, quiet.stderr, ctx.cwd);
        if (violations.paths.length === 0 && violations.hosts.length === 0) {
          return answer(quiet, timeoutS, ctx);
        }
        facts = {
          ...(violations.paths.length && { paths: violations.paths }),
          ...(violations.hosts.length && { hosts: violations.hosts }),
        };
      }
      const verdict = await ctx.violation(facts);
      if (!verdict.allowed) throw new Error(verdict.reason);
      fence.approve(ctx.app, facts.paths ?? [], facts.hosts ?? []);
      const wrap = await fence.wrap(command, { cwd: ctx.cwd, app: ctx.app, tier: 'consented' });
      const outcome = await run({ ...base, argv: wrap.argv, env: { ...wrap.env, ...SHELL_ENV } });
      return answer(outcome, timeoutS, ctx);
    },
  };
}
