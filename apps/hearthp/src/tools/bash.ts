/**
 * `bash` and `bash_wait`. `bash` runs a shell command in the session's
 * working folder, always mutating; a command still running after its
 * yield answers its output so far and its process number, and runs on in
 * the background, where `bash_wait` reads it, writes to its input and
 * stops it. Under the fence a command runs once, to its end, and writes
 * the session's read-write roots, the app's own data and what was allowed
 * in this conversation, reads the session's roots (all but the home root
 * where the fence does not reach it), and reaches the hosts allowed in
 * it, and every address while its app is at Full access. What the fence
 * kept it from is found by the answer that reports its end: at
 * Supervised a card asks, at Auto the reviewer decides, and at Full
 * access it is allowed; what is allowed goes to the later commands of the
 * conversation, and the agent is told to run the command again. The
 * answer says what the command was kept from and that it may have
 * changed files before that. Without a fence, or at Bypass all
 * permissions, the command runs with the person's own access.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { PERMISSION_LEVEL_LABELS, type Content, type SessionRoot } from '@hearthscale/contract';
import { atFullAccess, keptFrom } from '../consent/ladder.ts';
import {
  appOwner,
  conversationOwner,
  type Fence,
  type RunPolicy,
  type Violations,
} from '../env/fence.ts';
import { findBash, shellQuote } from '../env/runs.ts';
import { isInside } from './paths.ts';
import type { Got, Proc, Processes, ProcessSpec } from '../harness/processes.ts';
import {
  outputCap,
  stringArg,
  numberArg,
  ToolFailure,
  type CoreTool,
  type ToolRun,
} from './types.ts';

const YIELD_DEFAULT_S = 10;
const YIELD_MAX_S = 30;
/** The longest `bash_wait` waits when it only reads. */
const READ_MAX_S = 300;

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

/** What bash on Windows needs of a command and of a Windows path. */
const ON_WINDOWS =
  process.platform === 'win32'
    ? ' The shell is bash on Windows: use bash commands such as rm, cp and ls, not cmd commands such as del or dir, and write Windows paths with forward slashes (C:/Users/…) or in quotes.'
    : '';

/** What the fence kept a command from, and what that means. */
function keptWords(kept: Violations): string {
  return `The sandbox kept this command from ${keptFrom(kept)}. It ran to its end, so it may have changed files before that.`;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** An answer as the model reads it. A command that runs on: its number
 *  and its output so far. One that ended: its output, the whole capture
 *  kept when an answer left some out, what the fence kept it from, and
 *  the exit in words; a failure or a stop fails the call. */
async function reply(
  proc: Proc,
  got: Got,
  run: ToolRun,
  processes: Processes,
  fence: Fence,
): Promise<Content[]> {
  if (!got.end) {
    const head = `Process ${proc.id} is running, ${seconds(Date.now() - proc.since)} so far; read it, answer what it asks or stop it with bash_wait.`;
    return [{ kind: 'text', text: got.text ? `${head}\n${got.text}` : head }];
  }
  const end = got.end;
  const content: Content[] = [];
  let text = got.text;
  if (proc.cut && !proc.kept) {
    proc.kept = true;
    content.push(await run.spill(await processes.capture(proc), 'output.txt', 'text/plain'));
    text += '\n[The whole output is kept as an asset.]';
  }
  const kept = !proc.reported && !end.stopped && proc.spec.violations?.(end.stderr);
  proc.reported = true;
  if (kept && kept.reads.length > 0) {
    text =
      `${text}\n\nThe sandbox kept this command from reading ${kept.reads.join(', ')}. Read files outside the session's folders with read, grep and find.`.trim();
  }
  if (kept && kept.platform.length > 0) {
    text =
      `${text}\n\nThe sandbox kept this command from reaching ${kept.platform.join(', ')}, the port of Hearthscale itself, which no command reaches.`.trim();
  }
  if (kept && (kept.paths.length > 0 || kept.hosts.length > 0)) {
    const verdict = await run.violation({
      command: proc.spec.command,
      ...(kept.paths.length && { paths: kept.paths }),
      ...(kept.hosts.length && { hosts: kept.hosts }),
      stderr: kept.lines.join('\n'),
    });
    if (verdict.allowed) {
      fence.approve(`session:${run.context.authoritySession!}`, kept.paths, kept.hosts);
    }
    const again = 'run the command again if it still needs it.';
    const then = !verdict.allowed
      ? verdict.reason
      : verdict.decidedBy === 'review'
        ? `The review allowed this for the rest of the conversation: ${again}`
        : verdict.decidedBy === 'level'
          ? `${PERMISSION_LEVEL_LABELS[run.level()]} allows this for the rest of the conversation: ${again}`
          : verdict.lasting
            ? `The person allowed this from now on, in later conversations too: ${again}`
            : `The person allowed this for the rest of the conversation: ${again}`;
    text = `${text}\n\n${keptWords(kept)} ${then}`.trim();
  }
  const status = end.stopped
    ? `The command was stopped: ${end.stopped}.`
    : end.code === 0
      ? 'Exit code 0.'
      : `Exit code ${end.code}.${backslashHint(proc.spec.command)}`;
  const left = end.leftBehind
    ? ' It left processes running, which ended with it: run a long command as it is, and it runs on in the background.'
    : '';
  content.unshift({ kind: 'text', text: `${text ? `${text}\n\n` : ''}${status}${left}` });
  await processes.close(proc);
  if (end.stopped || end.code !== 0) throw new ToolFailure(content);
  return content;
}

/** Seconds from an argument, within bounds, as milliseconds. */
const waitOf = (args: Record<string, unknown>, most: number) =>
  Math.min(Math.max(0, numberArg(args, 'yield_s') ?? YIELD_DEFAULT_S), most) * 1000;

/** The label a command of an app runs under. */
export const commandLabel = (app: string): string => `bash ${app}`;

/** The folders and hosts a command of one conversation reaches: the
 *  app's own data, its roots and what was allowed in the conversation.
 *  The roots the manifest names are the app's in every conversation; the
 *  rest belong to the conversation. Where the fence does not reach the
 *  home folder, a root that is the home folder or holds it is left out. */
export function commandPolicy(
  fence: Fence,
  app: string,
  conversation: string,
  roots: SessionRoot[],
): RunPolicy {
  const allowed = fence.approvedIn(`session:${conversation}`);
  const home = homedir();
  const reach = fence.reachesHome() ? roots : roots.filter((r) => !isInside(home, r.path));
  const own = reach.filter((r) => r.kind === 'home' || r.kind === 'workspace');
  const theirs = reach.filter((r) => !own.includes(r));
  const writable = (of: SessionRoot[]) =>
    of.filter((r) => r.mode === 'read-write').map((r) => r.path);
  return {
    folders: [
      {
        owner: appOwner(app),
        write: [join(fence.appDataDir, app), ...writable(own)],
        read: own.map((r) => r.path),
      },
      {
        owner: conversationOwner(app, conversation),
        write: [...writable(theirs), ...allowed.write],
        read: theirs.map((r) => r.path),
        create: allowed.create,
      },
    ],
    hosts: allowed.hosts,
  };
}

export function bashTools(fence: Fence, processes: Processes): CoreTool[] {
  const noHome = !fence.reachesHome()
    ? " In the sandbox a command reaches the session's folders but not the home folder: read files elsewhere with read, grep and find."
    : '';
  const bash: CoreTool = {
    title: 'Run a command',
    definition: {
      name: 'bash',
      description: `Runs a bash command in the session's working folder and answers its output with the exit code. A command still running after yield_s seconds keeps running in the background and answers its output so far with its process number; bash_wait then reads it, answers what it asks on its input, or stops it. So to start a long command without waiting for it, run it as it is with a small yield_s: never add &, nohup or a redirect of its output to a file, since what a command leaves running ends with it. A timeout kills the command after that many seconds, so leave it out for a command that should run to its end. Prefer read, grep and find for files.${ON_WINDOWS}${noHome}`,
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'The bash command' },
          yield_s: {
            type: 'number',
            description: `Seconds to wait for the end before answering; the command keeps running after that (default ${YIELD_DEFAULT_S}, at most ${YIELD_MAX_S})`,
          },
          timeout: {
            type: 'number',
            description:
              'Seconds after which the command is killed, also while it runs in the background; leave it out unless the command must be killed',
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
      const timeoutS = numberArg(args, 'timeout');
      const specOf = async (): Promise<ProcessSpec> => {
        if (!fence.enforced() || ctx.level() === 'bypass') {
          // Git Bash on Windows names the command's process group, which the
          // Windows tree loses once a process it started outlives its parent.
          const group =
            process.platform === 'win32'
              ? `printf '%s' "$$" > ${shellQuote(processes.groupFile(ctx.context.session!, ctx.context.call).replace(/\\/g, '/'))}\n`
              : '';
          return {
            argv: [findBash(), '-c', `${group}${command}`],
            env: { ...process.env, ...SHELL_ENV },
            command,
            release: async () => {},
          };
        }
        const policy = commandPolicy(fence, ctx.app, ctx.context.authoritySession!, ctx.roots);
        const fenced = await fence.wrap(command, {
          cwd: ctx.cwd,
          label: commandLabel(ctx.app),
          ...(ctx.onUpdate && { onWait: ctx.onUpdate }),
          policy: { ...policy, everyHost: () => atFullAccess(ctx.level()) },
          env: SHELL_ENV,
        });
        return {
          argv: fenced.argv,
          env: fenced.env,
          command,
          release: () => fenced.release(),
          violations: (stderr) => fenced.violations(stderr),
        };
      };
      const build = async (): Promise<ProcessSpec> => {
        const spec = await specOf();
        if (timeoutS !== undefined && timeoutS > 0) spec.timeoutMs = timeoutS * 1000;
        return spec;
      };
      const proc = await processes.start(ctx, build);
      const got = await processes.answer(
        proc,
        waitOf(args, YIELD_MAX_S),
        ctx.signal,
        outputCap(ctx.contextTokens),
      );
      return reply(proc, got, ctx, processes, fence);
    },
  };
  const wait: CoreTool = {
    title: 'Read a command',
    definition: {
      name: 'bash_wait',
      description:
        'Reads a command that runs in the background: answers its output since the last answer, and its exit code once it has ended. input writes a line to its standard input, as the answer to what it asks; stop ends it with every process under it.',
      parameters: {
        type: 'object',
        properties: {
          process: { type: 'number', description: 'The process number bash answered' },
          input: { type: 'string', description: 'A line for its standard input' },
          stop: { type: 'boolean', description: 'End the command' },
          yield_s: {
            type: 'number',
            description: `Seconds to wait for more output or the end (default ${YIELD_DEFAULT_S}; at most ${READ_MAX_S} when only reading, else ${YIELD_MAX_S})`,
          },
        },
        required: ['process'],
      },
    },
    mutating: false,
    outbound: false,
    target: () => null,
    async body(args, ctx) {
      const id = numberArg(args, 'process');
      if (id === undefined) throw new Error('"process" is required');
      const session = ctx.context.session!;
      const proc = processes.procOf(session, id);
      if (!proc) {
        const ended = await processes.ended(session, id);
        if (!ended) throw new Error(`there is no process ${id} in this conversation`);
        return [{ kind: 'text', text: ended }];
      }
      const input = typeof args.input === 'string' ? args.input : '';
      if (args.stop === true) await processes.stop(proc, 'stopped by the agent');
      else if (input) processes.write(proc, input.endsWith('\n') ? input : `${input}\n`);
      const reading = input === '' && args.stop !== true;
      const got = await processes.answer(
        proc,
        waitOf(args, reading ? READ_MAX_S : YIELD_MAX_S),
        ctx.signal,
        outputCap(ctx.contextTokens),
      );
      return reply(proc, got, ctx, processes, fence);
    },
  };
  return [bash, wait];
}
