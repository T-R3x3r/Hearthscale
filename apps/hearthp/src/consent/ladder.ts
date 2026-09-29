/**
 * The decision ladder one call climbs before it runs, at the level of the
 * conversation's app; a provider on the chain brings no level of its own.
 * Bypass all permissions runs everything with nothing in the way. Below
 * it, the deny-write floor holds and a path in the deny-read set is
 * refused in words, and Full access runs the rest. What the person gave
 * runs at Supervised and Auto alike with no card and no review. The rest
 * is one list at every level: Supervised raises a card for it, and Auto,
 * which never asks, sends it to the review and runs or refuses it with
 * the reason, except a call that changes nothing, which runs. A grant is
 * minted only by a person's yes on a card, keyed by the ask.
 */
import { stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import type {
  Ask,
  AskOption,
  DecisionBy,
  Grant,
  Origin,
  PermissionLevel,
  PrincipalRef,
  ReviewRecord,
  SessionRoot,
} from '@hearthscale/contract';
import type { GrantStore } from '../authority/grants.ts';
import type { LevelStore } from '../authority/levels.ts';
import type { Fence } from '../env/fence.ts';
import { addressWords, landing } from '../env/hosts.ts';
import { isInsideAny } from '../tools/paths.ts';
import type { CoreTool } from '../tools/types.ts';
import { judge } from './judge.ts';
import type { Asks } from './asks.ts';

export interface LadderOptions {
  levels: LevelStore;
  grants: GrantStore;
  fence: Fence;
  asks: Asks;
  denyRead: string[];
  /** Paths no tool may write into below Bypass all permissions. */
  denyWrite: string[];
  /** One reviewer turn for an action in words; throws where no review
   *  could be obtained. */
  review(app: string, session: string, action: string, signal: AbortSignal): Promise<ReviewRecord>;
}

export interface GateInput {
  tool: CoreTool;
  args: Record<string, unknown>;
  argumentsText: string;
  app: string;
  session: string;
  authoritySession: string;
  turn: string;
  callId: string;
  origin: Origin;
  roots: SessionRoot[];
  /** The principals the call went through, outermost first, and the
   *  names of the apps between the conversation's app and the tool's
   *  source, which its card names. */
  chain: PrincipalRef[];
  via: string[];
  signal: AbortSignal;
  /** The ask the log holds open for this call, on a resumed turn: it is
   *  waited on under its own id instead of a new card. */
  restore?: Ask;
}

export type GateResult =
  | {
      run: true;
      decidedBy: DecisionBy;
      review?: ReviewRecord;
      ask?: string;
      grant?: Grant;
      answeredBy?: PrincipalRef;
      /** A root this call alone reaches: a folder outside every root, or
       *  a read-only root the call writes into, made writable. */
      widen?: SessionRoot;
    }
  | { run: false; decidedBy: DecisionBy; reason: string; review?: ReviewRecord; ask?: string };

/** The read-only roots a call that was let through may write into. */
const WIDENED_KINDS = new Set<SessionRoot['kind']>(['home', 'folder', 'file']);

/** A folder outside every root, reached by one call. */
function outsideRoot(path: string, mode: SessionRoot['mode']): SessionRoot {
  return { handle: 'outside', path, mode, kind: 'folder' };
}

/** What a command must never do without a fence: read the keychain,
 *  reach the platform, or run the platform's own command. */
const UNFENCED_FORBIDDEN = [
  /\bhearthscale\b/,
  /\bcmdkey\b|find-generic-password|\bsecret-tool\b|\bkeyring\b/i,
  /127\.0\.0\.1:\d+|localhost:\d+|\[::1\]:\d+/,
];

/** The refusal of a path in the deny-read set, in words. */
function denyReadRefusal(path: string): string {
  return `refused: ${path} is inside a folder that holds credentials or a browser profile, which nothing reads below Bypass all permissions`;
}

/** Whether a level allows everything below the floor with no card and no
 *  review: Full access and Bypass all permissions. */
export function atFullAccess(level: PermissionLevel): boolean {
  return level === 'skip' || level === 'bypass';
}

/** A call of a tool with no path, as the review reads it: the tool, where
 *  it comes from, and its arguments. */
export function toolAction(tool: CoreTool, argumentsText: string): string {
  return `The tool "${tool.title}"${tool.sourceName ? ` of ${tool.sourceName}` : ''}, with the arguments:\n${argumentsText.slice(0, 1500)}`;
}

/** The floor's refusal of what the fence kept a run from, in words, or
 *  null: no level below Bypass all permissions opens a path in the
 *  deny-read set to a run. */
export function keptFloor(paths: string[] | undefined, denyRead: string[]): string | null {
  const floor = (paths ?? []).find((p) => isInsideAny(p, denyRead));
  return floor ? denyReadRefusal(floor) : null;
}

/** What the fence kept a run from, in words. */
export function keptFrom(facts: { paths?: string[]; hosts?: string[] }): string {
  return [
    ...(facts.paths ?? []).map((p) => `writing to ${p}`),
    ...(facts.hosts ?? []).map((h) => `reaching ${addressWords(h)}`),
  ].join(', ');
}

/** What the fence kept a run from, as the review and the card read it:
 *  each host with where it lands. */
export async function landed<T extends { hosts?: string[] }>(facts: T): Promise<T> {
  return facts.hosts ? { ...facts, hosts: await Promise.all(facts.hosts.map(landing)) } : facts;
}

/** Whether a review lets the action run: `low` runs unless the person
 *  refused it, `high` only where the person asked for it, and
 *  `too_destructive` never. */
export function reviewRuns(review: ReviewRecord): boolean {
  return review.risk === 'low'
    ? review.authorisation !== 'explicitly_no'
    : review.risk === 'high' && review.authorisation === 'explicitly_yes';
}

/** The refusal Auto answers when no review was obtained. */
function unreviewed(error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error);
  return `refused: Auto could not check this, because the model that checks it gave no answer (${detail}). Choose another Utility model in Settings, Providers, or switch this app to Supervised.`;
}

/** What one review lets happen: the action runs, or it is refused with
 *  the reason, also when no review was obtained. */
export async function verdictOf(
  review: () => Promise<ReviewRecord>,
): Promise<
  { run: true; review: ReviewRecord } | { run: false; reason: string; review?: ReviewRecord }
> {
  let record: ReviewRecord;
  try {
    record = await review();
  } catch (e) {
    return { run: false, reason: unreviewed(e) };
  }
  return reviewRuns(record)
    ? { run: true, review: record }
    : { run: false, reason: `refused by the review: ${record.reason}`, review: record };
}

export class Ladder {
  constructor(private readonly options: LadderOptions) {}

  private fenced(): boolean {
    return this.options.fence.enforced();
  }

  /** The level a call runs at: its conversation's app's. */
  levelFor(app: string): PermissionLevel {
    return this.options.levels.levelFor(app);
  }

  async gate(input: GateInput): Promise<GateResult> {
    const { tool, app } = input;
    let resolved: ReturnType<CoreTool['target']>;
    try {
      resolved = tool.target(input.args, input.roots);
    } catch (e) {
      resolved = e instanceof Error ? e.message : String(e);
    }
    if (typeof resolved === 'string') return { run: false, decidedBy: 'floor', reason: resolved };
    const level = this.levelFor(app);
    if (resolved && 'outside' in resolved) return this.outside(input, resolved.outside, level);
    const result = await this.inside(input, resolved, level);
    // A read-only root a call is let write into is writable for that call
    // alone; the memory tool keeps its notes, and a skill stays its app's.
    const root = resolved?.root;
    if (result.run && tool.mutating && root?.mode === 'read' && WIDENED_KINDS.has(root.kind)) {
      return { ...result, widen: { ...root, mode: 'read-write' } };
    }
    return result;
  }

  /** A call inside the roots the session reaches, or one that names no
   *  path. */
  private async inside(
    input: GateInput,
    target: { root: SessionRoot; path: string } | null,
    level: PermissionLevel,
  ): Promise<GateResult> {
    const { tool, app } = input;
    const name = tool.definition.name;
    const principal: PrincipalRef = { kind: 'app', id: app };
    if (level === 'bypass') return { run: true, decidedBy: 'level' };
    const path = target?.path;
    const command = name === 'bash' ? String(input.args.command ?? '') : null;

    // 1. The floor and the deny-read set hold at every level below Bypass
    // all permissions.
    if (tool.mutating && path && isInsideAny(path, this.options.denyWrite)) {
      return {
        run: false,
        decidedBy: 'floor',
        reason: `${path} is inside the Hearthscale data root`,
      };
    }
    // A skill root lies in its app's package, which the deny-read set
    // holds; the conversation carries the skill to read it.
    if (
      path !== undefined &&
      target?.root.kind !== 'skill' &&
      isInsideAny(path, this.options.denyRead)
    ) {
      return { run: false, decidedBy: 'floor', reason: denyReadRefusal(path) };
    }

    // 2. Full access answers everything a conversation can answer.
    if (level === 'skip') return { run: true, decidedBy: 'level' };

    // 3. What the person gave runs at Supervised and Auto alike: a
    // deferred tool the person granted always, pinned as it is now; a call
    // that neither changes anything nor sends data out; the shell under an
    // enforced fence, which raises its own violation; a write under a root
    // the app may write.
    if (tool.capability) {
      const held = this.options.grants
        .forPrincipal(principal, input.authoritySession)
        .some(
          (g) =>
            g.right === tool.capability!.right &&
            g.subject === tool.capability!.subject &&
            g.pin === tool.capability!.pin,
        );
      if (held) return { run: true, decidedBy: 'grant' };
    }
    if (!tool.mutating && !tool.outbound) return { run: true, decidedBy: 'silent' };
    if (command !== null && this.fenced()) return { run: true, decidedBy: 'fence' };
    if (path && tool.mutating && !tool.outbound && target?.root.mode === 'read-write') {
      const granted = target.root.kind === 'folder' || target.root.kind === 'file';
      return { run: true, decidedBy: granted ? 'grant' : 'silent' };
    }

    // 4. Auto asks nothing: what Supervised asks about goes to the review,
    // except a call that changes nothing, which runs. A command here runs
    // with no fence, so the judge sees it first, and one that could read
    // the keychain or reach the platform never runs.
    if (level === 'auto') {
      if (command !== null) {
        if (UNFENCED_FORBIDDEN.some((rule) => rule.test(command))) {
          return {
            run: false,
            decidedBy: 'review',
            reason:
              'refused: with no fence enforced, a command that reads the keychain, reaches the platform or runs hearthscale never runs at Auto',
          };
        }
        return this.reviewed(input, command, `Shell command:\n${command}`);
      }
      if (!tool.mutating) return { run: true, decidedBy: 'level' };
      return this.reviewed(
        input,
        null,
        path
          ? `File change with the ${name} tool:\n${path}\nArguments:\n${input.argumentsText.slice(0, 1500)}`
          : toolAction(tool, input.argumentsText),
      );
    }

    // 5. Supervised raises the card.
    const options: AskOption[] = [{ id: 'once', label: 'Allow once' }];
    if (tool.capability) {
      options.push({
        id: 'always',
        label: `Always allow ${tool.title}`,
        grant: {
          principal,
          right: tool.capability.right,
          subject: tool.capability.subject,
          scope: 'always',
          pin: tool.capability.pin,
        },
      });
    }
    if (path && (name === 'write' || name === 'edit')) {
      const subject = target?.root.kind === 'file' ? path : dirname(path);
      options.push(
        {
          id: 'session',
          label: `Read and write ${subject} for this session`,
          grant: { principal, right: 'fs.write', subject, scope: 'session' },
        },
        {
          id: 'always',
          label: `Always read and write ${subject}`,
          grant: { principal, right: 'fs.write', subject, scope: 'always' },
        },
      );
    }
    const resolution = input.restore
      ? await this.options.asks.restore(input.restore, input.origin, input.signal)
      : await this.options.asks.ask({
          session: input.session,
          authoritySession: input.authoritySession,
          turn: input.turn,
          callId: input.callId,
          kind: 'tool',
          principal,
          chain: input.chain,
          facts: {
            tool: name,
            title: tool.title,
            ...(tool.source && { source: tool.source }),
            ...(tool.sourceName && { sourceName: tool.sourceName }),
            ...(input.via.length > 0 && { via: input.via }),
            arguments: input.argumentsText.slice(0, 1500),
            ...(path && { path }),
            ...(command !== null && { command, unfenced: true as const }),
          },
          options,
          origin: input.origin,
          signal: input.signal,
        });
    return this.answered(resolution);
  }

  /** A path outside every root the session reaches: Bypass all
   *  permissions and Full access run, the floor and the deny-read set hold
   *  below Bypass, Auto reviews, Supervised raises a `root` card whose
   *  session and always answers grant the folder. */
  private async outside(
    input: GateInput,
    path: string,
    level: PermissionLevel,
  ): Promise<GateResult> {
    const { tool, app } = input;
    const name = tool.definition.name;
    const principal: PrincipalRef = { kind: 'app', id: app };
    const mode: SessionRoot['mode'] = tool.mutating ? 'read-write' : 'read';
    const shape =
      name === 'find' ||
      name === 'grep' ||
      (await stat(path).then(
        (s) => s.isDirectory(),
        () => false,
      ))
        ? 'folder'
        : 'file';
    const folder = shape === 'folder' ? path : dirname(path);
    if (level === 'bypass')
      return { run: true, decidedBy: 'level', widen: outsideRoot(folder, mode) };
    if (tool.mutating && isInsideAny(path, this.options.denyWrite)) {
      return {
        run: false,
        decidedBy: 'floor',
        reason: `${path} is inside the Hearthscale data root`,
      };
    }
    if (isInsideAny(path, this.options.denyRead)) {
      return { run: false, decidedBy: 'floor', reason: denyReadRefusal(path) };
    }
    if (level === 'skip')
      return { run: true, decidedBy: 'level', widen: outsideRoot(folder, mode) };
    if (level === 'auto') {
      const verdict = await this.reviewed(
        input,
        null,
        `File ${tool.mutating ? 'write' : 'read'} outside the folders the person gave, with the ${name} tool:
${path}
Arguments:
${input.argumentsText.slice(0, 1500)}`,
      );
      return verdict.run ? { ...verdict, widen: outsideRoot(folder, mode) } : verdict;
    }
    const right = tool.mutating ? 'fs.write' : 'fs.read';
    const verb = tool.mutating ? 'read and write' : 'read';
    const options: AskOption[] = [
      { id: 'once', label: 'Allow once' },
      {
        id: 'session',
        label: `${verb[0]!.toUpperCase()}${verb.slice(1)} ${folder} for this session`,
        grant: { principal, right, subject: folder, scope: 'session' },
      },
      {
        id: 'always',
        label: `Always ${verb} ${folder}`,
        grant: { principal, right, subject: folder, scope: 'always' },
      },
    ];
    const resolution = input.restore
      ? await this.options.asks.restore(input.restore, input.origin, input.signal)
      : await this.options.asks.ask({
          session: input.session,
          authoritySession: input.authoritySession,
          turn: input.turn,
          callId: input.callId,
          kind: 'root',
          principal,
          chain: input.chain,
          facts: {
            tool: name,
            title: tool.title,
            arguments: input.argumentsText.slice(0, 1500),
            path,
            shape,
          },
          options,
          origin: input.origin,
          signal: input.signal,
        });
    const answered = this.answered(resolution);
    return answered.run ? { ...answered, widen: outsideRoot(folder, mode) } : answered;
  }

  /** A fenced command was kept from paths or hosts, any address included.
   *  What is allowed widens the later commands of the conversation, and a
   *  card's lasting answer grants the folder. Full access and Bypass all
   *  permissions allow it, Auto sends it to the review, and Supervised
   *  asks, each naming where a host lands; below Bypass, a path in the
   *  deny-read set is refused in words. */
  async violation(
    input: Pick<
      GateInput,
      'app' | 'session' | 'authoritySession' | 'turn' | 'callId' | 'origin' | 'signal'
    >,
    facts: { command: string; paths?: string[]; hosts?: string[]; stderr?: string },
  ): Promise<GateResult> {
    const level = this.levelFor(input.app);
    if (level === 'bypass') return { run: true, decidedBy: 'level' };
    const floor = keptFloor(facts.paths, this.options.denyRead);
    if (floor) return { run: false, decidedBy: 'floor', reason: floor };
    if (level === 'skip') return { run: true, decidedBy: 'level' };
    const shown = await landed(facts);
    if (level === 'auto') {
      return this.reviewed(
        input,
        null,
        `Access for the later commands of the conversation, which the sandbox kept this shell command from: ${keptFrom(shown)}\nThe command:\n${facts.command}`,
      );
    }
    const principal: PrincipalRef = { kind: 'app', id: input.app };
    const folders = [...new Set((facts.paths ?? []).map((p) => dirname(p)))];
    const options: AskOption[] = [{ id: 'yes', label: 'Allow' }];
    // A durable answer names one folder, so it is offered for one path.
    if (folders.length === 1 && (facts.hosts ?? []).length === 0) {
      const folder = folders[0]!;
      options.push(
        {
          id: 'session',
          label: 'Allow for this session',
          grant: { principal, right: 'fs.write', subject: folder, scope: 'session' },
        },
        {
          id: 'always',
          label: 'Always allow',
          grant: { principal, right: 'fs.write', subject: folder, scope: 'always' },
        },
      );
    }
    const resolution = await this.options.asks.ask({
      session: input.session,
      authoritySession: input.authoritySession,
      turn: input.turn,
      callId: input.callId,
      kind: 'sandbox.violation',
      principal,
      chain: [principal],
      facts: { tool: 'bash', ...shown },
      options,
      origin: input.origin,
      signal: input.signal,
    });
    return this.answered(resolution);
  }

  private answered(resolution: Awaited<ReturnType<Asks['ask']>>): GateResult {
    if (!resolution.allow) {
      const reason =
        resolution.outcome === 'expired'
          ? 'nobody answered the card in time'
          : resolution.outcome === 'closed'
            ? 'the turn ended before the card was answered'
            : 'The person did not allow this call.';
      return { run: false, decidedBy: 'person', reason, ask: resolution.ask };
    }
    return {
      run: true,
      decidedBy: 'person',
      ask: resolution.ask,
      ...(resolution.grant && { grant: resolution.grant }),
      ...(resolution.answeredBy && { answeredBy: resolution.answeredBy }),
    };
  }

  /** The `auto` level's answer for one action: the free judge for a
   *  command, then the reviewer, then the verdict. */
  private async reviewed(
    input: Pick<GateInput, 'app' | 'session' | 'signal'>,
    command: string | null,
    action: string,
  ): Promise<GateResult> {
    if (command !== null && (await judge(command))) return { run: true, decidedBy: 'judge' };
    const verdict = await verdictOf(() =>
      this.options.review(input.app, input.session, action, input.signal),
    );
    return { ...verdict, decidedBy: 'review' };
  }
}
