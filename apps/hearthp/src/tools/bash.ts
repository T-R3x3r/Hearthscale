/**
 * The `bash` tool: a shell command in the session's working folder,
 * always mutating. It writes the session's read-write roots in either
 * tier of the fence. When the fence is what let the call run, it runs
 * quietly first, and a violation or the wall raises the
 * `sandbox.violation` card before the consented run starts over; a call
 * the level, the judge, the review or the person let run goes straight to
 * the consented tier, still fenced, and a violation there is refused in
 * words. Without a fence, or at Bypass all permissions, the command runs
 * with the person's own access. The answer is the tail of the output with
 * the exit in words; a clipped capture is kept whole as an asset.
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

/** A failed command that names a Windows path with bare backslashes,
 *  which bash reads as escapes, is told so beside its exit. */
function backslashHint(command: string): string {
  if (process.platform !== 'win32') return '';
  const bare = command.replace(/'[^']*'|"[^"]*"/g, '');
  return /[A-Za-z]:\\/.test(bare)
    ? ' Bash reads a backslash as an escape: write Windows paths with forward slashes (C:/Users/…) or in quotes.'
    : '';
}

/** The outcome as the model reads it: the output tail, then the exit. */
async function answer(
  outcome: RunOutcome,
  command: string,
  timeoutS: number,
  run: ToolRun,
): Promise<Content[]> {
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
        : `Exit code ${outcome.code}.${backslashHint(command)}`;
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

/** What bash on Windows needs of a command and of a Windows path. */
const ON_WINDOWS =
  process.platform === 'win32'
    ? ' The shell is bash on Windows: use bash commands such as rm, cp and ls, not cmd commands such as del or dir, and write Windows paths with forward slashes (C:/Users/…) or in quotes.'
    : '';

export function bashTool(fence: Fence | null): CoreTool {
  return {
    title: 'Run a command',
    definition: {
      name: 'bash',
      description: `Runs a bash command in the session's working folder and answers the tail of its output with the exit code. The default timeout is ${DEFAULT_TIMEOUT_S} seconds and the most is ${MAX_TIMEOUT_S}; a command that needs more must be split. Prefer read, grep and find for files.${ON_WINDOWS}`,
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
      if (!fence?.enforced() || ctx.level === 'bypass') {
        const outcome = await run({
          ...base,
          argv: [findBash(), '-c', command],
          env: { ...process.env, ...SHELL_ENV },
        });
        return answer(outcome, command, timeoutS, ctx);
      }
      const own = ctx.roots.filter((r) => r.mode === 'read-write').map((r) => r.path);
      // A run the level, the judge, the review or the person let through
      // reports what the fence refused; a rerun after a card only answers.
      const consented = async (report: boolean) => {
        const wrap = await fence.wrap(command, {
          cwd: ctx.cwd,
          app: ctx.app,
          tier: 'consented',
          own,
        });
        const outcome = await run({ ...base, argv: wrap.argv, env: { ...wrap.env, ...SHELL_ENV } });
        if (!report || outcome.code === 0 || outcome.aborted || outcome.timedOut)
          return answer(outcome, command, timeoutS, ctx);
        const tripped = fence.violationsFor(
          wrap.commandId,
          outcome.stderr,
          ctx.cwd,
          fence.ownOf(ctx.app, 'consented', own),
        );
        if (tripped.paths.length === 0 && tripped.hosts.length === 0)
          return answer(outcome, command, timeoutS, ctx);
        const verdict = await ctx.violation({
          ...(tripped.paths.length && { paths: tripped.paths }),
          ...(tripped.hosts.length && { hosts: tripped.hosts }),
          stderr: tripped.lines.join('\n'),
        });
        const words = verdict.allowed ? '' : verdict.reason;
        return answer(
          { ...outcome, output: `${outcome.output}\n\n${words}`.trim() },
          command,
          timeoutS,
          ctx,
        );
      };
      if (ctx.decidedBy !== 'fence') return consented(true);

      const quietWrap = await fence.wrap(command, {
        cwd: ctx.cwd,
        app: ctx.app,
        tier: 'quiet',
        own,
      });
      const quiet = await run({
        ...base,
        argv: quietWrap.argv,
        env: { ...quietWrap.env, ...SHELL_ENV },
        wallMs: QUIET_WALL_MS,
      });
      if (!quiet.wallTimedOut && !quiet.aborted && quiet.code === 0)
        return answer(quiet, command, timeoutS, ctx);
      if (quiet.aborted || quiet.timedOut) return answer(quiet, command, timeoutS, ctx);

      let facts: { paths?: string[]; hosts?: string[]; notPreChecked?: true; stderr?: string };
      if (quiet.wallTimedOut) {
        facts = { notPreChecked: true };
      } else {
        const violations = fence.violationsFor(
          quietWrap.commandId,
          quiet.stderr,
          ctx.cwd,
          fence.ownOf(ctx.app, 'quiet', own),
        );
        if (violations.paths.length === 0 && violations.hosts.length === 0) {
          return answer(quiet, command, timeoutS, ctx);
        }
        facts = {
          ...(violations.paths.length && { paths: violations.paths }),
          ...(violations.hosts.length && { hosts: violations.hosts }),
          stderr: violations.lines.join('\n'),
        };
      }
      const verdict = await ctx.violation(facts);
      if (!verdict.allowed) throw new Error(verdict.reason);
      fence.approve(ctx.app, facts.paths ?? [], facts.hosts ?? []);
      return consented(false);
    },
  };
}
