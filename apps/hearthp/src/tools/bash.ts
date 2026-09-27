/**
 * The `bash` tool: a shell command in the session's working folder,
 * always mutating. Under the fence it runs once, to its end, and writes
 * the session's read-write roots, the app's own data and what the person
 * allowed in this conversation, and reaches only the hosts the person
 * allowed in it. What the fence kept it from is found when it ends: at
 * Supervised a card asks, and a yes allows it for the later commands of
 * the conversation; the other levels refuse in words. Either way the
 * answer says what the command was kept from and that it may have changed
 * files before that. Without a fence, or at Bypass all permissions, the
 * command runs with the person's own access. The answer is the tail of
 * the output with the exit in words; a clipped capture is kept whole as
 * an asset.
 */
import { join } from 'node:path';
import type { Content } from '@hearthscale/contract';
import type { Fence, Violations } from '../env/fence.ts';
import { findBash, run, type RunOutcome } from '../env/runs.ts';
import {
  outputCap,
  stringArg,
  numberArg,
  ToolFailure,
  type CoreTool,
  type ToolRun,
} from './types.ts';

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

/** What bash on Windows needs of a command and of a Windows path. */
const ON_WINDOWS =
  process.platform === 'win32'
    ? ' The shell is bash on Windows: use bash commands such as rm, cp and ls, not cmd commands such as del or dir, and write Windows paths with forward slashes (C:/Users/…) or in quotes.'
    : '';

/** What the fence kept a command from, and what that means. */
function keptWords(kept: Violations): string {
  const what = [
    ...kept.paths.map((p) => `writing to ${p}`),
    ...kept.hosts.map((h) => `reaching ${h}`),
  ].join(', ');
  return `The sandbox kept this command from ${what}. It ran to its end, so it may have changed files before that.`;
}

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
      const scope = `session:${ctx.context.authoritySession ?? ctx.context.session}`;
      const allowed = fence.approvedIn(scope);
      const fenced = await fence.wrap(command, {
        cwd: ctx.cwd,
        label: `bash ${ctx.app}`,
        ...(ctx.onUpdate && { onWait: ctx.onUpdate }),
        policy: {
          write: [
            join(fence.appDataDir, ctx.app),
            ...ctx.roots.filter((r) => r.mode === 'read-write').map((r) => r.path),
            ...allowed.paths,
          ],
          read: ctx.roots.map((r) => r.path),
          hosts: allowed.hosts,
        },
      });
      let outcome: RunOutcome;
      try {
        outcome = await run({ ...base, argv: fenced.argv, env: { ...fenced.env, ...SHELL_ENV } });
      } finally {
        await fenced.release();
      }
      const kept = fenced.violations(outcome.stderr);
      if ((kept.paths.length === 0 && kept.hosts.length === 0) || outcome.aborted) {
        return answer(outcome, command, timeoutS, ctx);
      }
      const verdict = await ctx.violation({
        ...(kept.paths.length && { paths: kept.paths }),
        ...(kept.hosts.length && { hosts: kept.hosts }),
        stderr: kept.lines.join('\n'),
      });
      if (verdict.allowed) fence.approve(scope, kept.paths, kept.hosts);
      const then = verdict.allowed
        ? 'The person allowed this for the rest of the conversation: run the command again if it still needs it.'
        : verdict.reason;
      return answer(
        { ...outcome, output: `${outcome.output}\n\n${keptWords(kept)} ${then}`.trim() },
        command,
        timeoutS,
        ctx,
      );
    },
  };
}
