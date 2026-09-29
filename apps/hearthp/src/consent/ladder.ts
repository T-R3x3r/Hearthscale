/**
 * The decision ladder one call climbs before it runs, at the level of the
 * conversation's app; a provider on the chain brings no level of its own.
 * Bypass all permissions runs everything with nothing in the way. Below
 * it, the deny-write floor holds and a path in the deny-read set is
 * refused in words; Full access runs the rest; Auto judges, then reviews,
 * then runs or refuses with the reason and never asks; Supervised runs the
 * silent cases and raises a card for the rest. A grant is minted only by a
 * person's yes on a card, keyed by the ask.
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
import { PERMISSION_LEVEL_LABELS } from '@hearthscale/contract';
import type { GrantStore } from '../authority/grants.ts';
import type { LevelStore } from '../authority/levels.ts';
import type { Fence } from '../env/fence.ts';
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

    const writable = target?.root.mode === 'read-write';

    // 3. Auto asks nothing. A command is judged and then reviewed; a
    // mutating call is reviewed; everything else runs inside the roots the
    // person gave.
    if (level === 'auto') {
      if (command !== null) {
        if (!this.fenced()) {
          const forbidden = UNFENCED_FORBIDDEN.find((rule) => rule.test(command));
          if (forbidden) {
            return {
              run: false,
              decidedBy: 'review',
              reason:
                'refused: with no fence enforced, a command that reads the keychain, reaches the platform or runs hearthscale never runs at Auto',
            };
          }
        }
        return this.reviewed(input, command, `Shell command:\n${command}`);
      }
      if (tool.mutating) {
        return this.reviewed(
          input,
          null,
          `File change with the ${name} tool${path ? `:\n${path}` : ''}\nArguments:\n${input.argumentsText.slice(0, 1500)}`,
        );
      }
      return { run: true, decidedBy: 'silent' };
    }

    // 4. Supervised. A read inside the roots and a write under a root the
    // app may write run silently; the shell runs quietly under an
    // enforced fence, which raises its own card on a violation; a
    // deferred tool the person granted always, pinned as it is now, runs.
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
    if (path && tool.mutating && !tool.outbound && writable) {
      const granted = target?.root.kind === 'folder' || target?.root.kind === 'file';
      return { run: true, decidedBy: granted ? 'grant' : 'silent' };
    }

    // 5. The card.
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
            ...(target && { root: target.root.handle }),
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

  /** A fenced run was kept from paths or hosts: Supervised asks, and a
   *  yes allows them to the later commands of the conversation, or as a
   *  durable grant of the folder. At Auto the reviewer decides the hosts
   *  a run needed, for the later commands of the conversation; a run also
   *  kept from a path, or kept again from a host the review allowed, is
   *  refused there in words, and Full access refuses every run so. */
  async violation(
    input: Pick<
      GateInput,
      'app' | 'session' | 'authoritySession' | 'turn' | 'callId' | 'origin' | 'signal'
    >,
    facts: { command: string; paths?: string[]; hosts?: string[]; stderr?: string },
  ): Promise<GateResult> {
    const level = this.levelFor(input.app);
    const hosts = facts.hosts ?? [];
    if (level === 'auto' && hosts.length > 0 && (facts.paths ?? []).length === 0) {
      // A host the review allowed opens no private address, so the fence
      // keeping it again means the host is on this computer or the local
      // network.
      const { reviewed } = this.options.fence.approvedIn(`session:${input.authoritySession}`);
      if (!hosts.some((host) => reviewed.includes(host))) {
        return this.reviewed(
          input,
          null,
          `Network access for the rest of the conversation, to ${hosts.join(', ')}, which this shell command needed:\n${facts.command}`,
        );
      }
    }
    if (level !== 'manual') {
      return { run: false, decidedBy: 'fence', reason: fenceRefusal(facts, level, 'command') };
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
      facts: { tool: 'bash', ...facts },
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

/** A fenced run's refusal in words, at a level that does not widen the
 *  fence for it: Auto widens it only for the hosts of a command its
 *  review allows. */
export function fenceRefusal(
  facts: { paths?: string[]; hosts?: string[] },
  level: PermissionLevel,
  run: 'command' | 'program',
): string {
  const what = [
    ...(facts.paths ?? []).map((p) => `write to ${p}`),
    ...(facts.hosts ?? []).map((h) => `reach ${h}`),
  ].join(', ');
  const why =
    level !== 'auto'
      ? `${PERMISSION_LEVEL_LABELS[level]} never widens the fence`
      : run === 'program'
        ? 'Auto never widens the fence for a program'
        : 'Auto never widens the fence for a path, or for an address on this computer or the local network';
  return `refused: the fenced ${run} tried to ${what}; ${why}`;
}
