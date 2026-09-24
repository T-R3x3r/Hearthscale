/**
 * The decision ladder one call climbs before it runs. The deny-write
 * floor holds at every level; Full access runs everything; Auto judges,
 * then reviews, then runs or refuses with the reason and never asks;
 * Supervised runs the silent cases and raises a card for the rest. A
 * grant is minted only by a person's yes on a card, keyed by the ask.
 */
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
import { LEVEL_LABELS, type LevelStore } from '../authority/levels.ts';
import type { Fence } from '../env/fence.ts';
import { isInsideAny } from '../tools/paths.ts';
import type { CoreTool } from '../tools/types.ts';
import { judge } from './judge.ts';
import type { Asks } from './asks.ts';

export interface LadderOptions {
  levels: LevelStore;
  grants: GrantStore;
  fence: Fence | null;
  asks: Asks;
  denyRead: string[];
  /** Paths no tool may write into, whatever the level says. */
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
      /** A folder outside every root the call may reach for this call. */
      outside?: { path: string; mode: SessionRoot['mode'] };
    }
  | { run: false; decidedBy: DecisionBy; reason: string; review?: ReviewRecord; ask?: string };

/** What a command must never do without a fence: read the keychain,
 *  reach the platform, or run the platform's own command. */
const UNFENCED_FORBIDDEN = [
  /\bhearthscale\b/,
  /\bcmdkey\b|find-generic-password|\bsecret-tool\b|\bkeyring\b/i,
  /127\.0\.0\.1:\d+|localhost:\d+|\[::1\]:\d+/,
];

export class Ladder {
  constructor(private readonly options: LadderOptions) {}

  private fenced(): boolean {
    return this.options.fence?.enforced() === true;
  }

  async gate(input: GateInput): Promise<GateResult> {
    const { tool, app } = input;
    const name = tool.definition.name;
    const principal: PrincipalRef = { kind: 'app', id: app };
    let resolved: ReturnType<CoreTool['target']>;
    try {
      resolved = tool.target(input.args, input.roots);
    } catch (e) {
      resolved = e instanceof Error ? e.message : String(e);
    }
    if (typeof resolved === 'string') return { run: false, decidedBy: 'floor', reason: resolved };
    // A call through providers runs at the strictest level over the chain.
    const order: PermissionLevel[] = ['manual', 'auto', 'skip'];
    const level = [app, ...(tool.chain ?? []).flatMap((p) => (p.kind === 'app' ? [p.id] : []))]
      .map((id) => this.options.levels.levelFor(id))
      .sort((a, b) => order.indexOf(a) - order.indexOf(b))[0]!;
    if (resolved && 'outside' in resolved) return this.outside(input, resolved.outside, level);
    const target = resolved;
    const path = target?.path;
    const command = name === 'bash' ? String(input.args.command ?? '') : null;

    // 1. The floor holds regardless of the level.
    if (tool.mutating && path && isInsideAny(path, this.options.denyWrite)) {
      return {
        run: false,
        decidedBy: 'floor',
        reason: `${path} is inside the Hearthscale data root`,
      };
    }

    // 2. Full access answers everything a conversation can answer.
    if (level === 'skip') return { run: true, decidedBy: 'level' };

    const denyRead = path !== undefined && isInsideAny(path, this.options.denyRead);
    const writable = target?.root.mode === 'read-write';

    // 3. Auto asks nothing. A command is judged and then reviewed; a
    // mutating or outbound call and a read in the deny-read set are
    // reviewed; everything else runs inside the roots the person gave.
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
      if (denyRead) {
        return this.reviewed(
          input,
          null,
          `File ${tool.mutating ? 'write' : 'read'} inside a folder that holds credentials or a browser profile, with the ${name} tool:\n${path}\nArguments:\n${input.argumentsText.slice(0, 1500)}`,
        );
      }
      if (tool.mutating || tool.outbound) {
        return this.reviewed(
          input,
          null,
          `${tool.mutating ? 'File change' : 'Outbound call'} with the ${name} tool${path ? `:\n${path}` : ''}\nArguments:\n${input.argumentsText.slice(0, 1500)}`,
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
    if (!denyRead) {
      if (!tool.mutating && !tool.outbound) return { run: true, decidedBy: 'silent' };
      if (command !== null && this.fenced()) return { run: true, decidedBy: 'fence' };
      if (path && tool.mutating && !tool.outbound && writable) {
        return { run: true, decidedBy: target?.root.kind === 'folder' ? 'grant' : 'silent' };
      }
    }

    // 5. The card.
    const options: AskOption[] = [{ id: 'once', label: 'Allow once' }];
    if (tool.capability) {
      options.push({
        id: 'always',
        label: `Always allow ${name}`,
        grant: {
          principal,
          right: tool.capability.right,
          subject: tool.capability.subject,
          scope: 'always',
          pin: tool.capability.pin,
        },
      });
    }
    if (
      path &&
      !denyRead &&
      (name === 'read' || name === 'find' || name === 'grep' || name === 'write' || name === 'edit')
    ) {
      const folder =
        target?.root.kind === 'folder' || name === 'find' || name === 'grep' ? path : dirname(path);
      const right = tool.mutating ? 'fs.write' : 'fs.read';
      const verb = tool.mutating ? 'read and write' : 'read';
      options.push(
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
          chain: [principal],
          facts: {
            tool: name,
            ...(tool.source && { source: tool.source }),
            arguments: input.argumentsText.slice(0, 1500),
            ...(path && { path }),
            ...(target && { root: target.root.handle }),
            ...(command !== null && { command }),
            ...(denyRead && { denyRead: true as const }),
            ...(command !== null && !this.fenced() && { unfenced: true as const }),
          },
          options,
          origin: input.origin,
          signal: input.signal,
        });
    return this.answered(resolution);
  }

  /** A path outside every root the session reaches: the floor holds,
   *  Full access runs, Auto reviews, Supervised raises a `root` card whose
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
    if (tool.mutating && isInsideAny(path, this.options.denyWrite)) {
      return {
        run: false,
        decidedBy: 'floor',
        reason: `${path} is inside the Hearthscale data root`,
      };
    }
    const denyRead = isInsideAny(path, this.options.denyRead);
    const folder = name === 'find' || name === 'grep' ? path : dirname(path);
    if (level === 'skip') return { run: true, decidedBy: 'level', outside: { path: folder, mode } };
    if (level === 'auto') {
      const verdict = await this.reviewed(
        input,
        null,
        `File ${tool.mutating ? 'write' : 'read'} outside the folders the person gave${denyRead ? ', inside a folder that holds credentials or a browser profile' : ''}, with the ${name} tool:
${path}
Arguments:
${input.argumentsText.slice(0, 1500)}`,
      );
      return verdict.run ? { ...verdict, outside: { path: folder, mode } } : verdict;
    }
    const right = tool.mutating ? 'fs.write' : 'fs.read';
    const verb = tool.mutating ? 'read and write' : 'read';
    const options: AskOption[] = [{ id: 'once', label: 'Allow once' }];
    if (!denyRead) {
      options.push(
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
      );
    }
    const resolution = input.restore
      ? await this.options.asks.restore(input.restore, input.origin, input.signal)
      : await this.options.asks.ask({
          session: input.session,
          authoritySession: input.authoritySession,
          turn: input.turn,
          callId: input.callId,
          kind: 'root',
          principal,
          chain: [principal],
          facts: {
            tool: name,
            arguments: input.argumentsText.slice(0, 1500),
            path,
            ...(denyRead && { denyRead: true as const }),
          },
          options,
          origin: input.origin,
          signal: input.signal,
        });
    const answered = this.answered(resolution);
    return answered.run ? { ...answered, outside: { path: folder, mode } } : answered;
  }

  /** A fenced run tripped over paths or hosts: Supervised asks and a yes
   *  widens that app's consented tier; Auto and Full access refuse with
   *  the reason and never widen the policy. */
  async violation(
    input: Pick<
      GateInput,
      'app' | 'session' | 'authoritySession' | 'turn' | 'callId' | 'origin' | 'signal'
    >,
    command: string,
    facts: { paths?: string[]; hosts?: string[]; notPreChecked?: true },
  ): Promise<GateResult> {
    const level = this.options.levels.levelFor(input.app);
    if (level !== 'manual') {
      const what = [
        ...(facts.paths ?? []).map((p) => `write to ${p}`),
        ...(facts.hosts ?? []).map((h) => `reach ${h}`),
        ...(facts.notPreChecked ? ['run longer than the fence pre-checks'] : []),
      ].join(', ');
      return {
        run: false,
        decidedBy: 'fence',
        reason: `refused: the fenced command tried to ${what}; ${LEVEL_LABELS[level]} never widens the fence`,
      };
    }
    const principal: PrincipalRef = { kind: 'app', id: input.app };
    const resolution = await this.options.asks.ask({
      session: input.session,
      authoritySession: input.authoritySession,
      turn: input.turn,
      callId: input.callId,
      kind: 'sandbox.violation',
      principal,
      chain: [principal],
      facts: { tool: 'bash', command, ...facts },
      options: [{ id: 'yes', label: 'Allow' }],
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
   *  command, then the reviewer, then the verdict. `low` runs unless the
   *  person refused it, `high` runs only where the person asked for it,
   *  and `too_destructive` never runs. */
  private async reviewed(
    input: GateInput,
    command: string | null,
    action: string,
  ): Promise<GateResult> {
    if (command !== null && (await judge(command))) return { run: true, decidedBy: 'judge' };
    let review: ReviewRecord;
    try {
      review = await this.options.review(input.app, input.session, action, input.signal);
    } catch (e) {
      return {
        run: false,
        decidedBy: 'review',
        reason: `refused: no review of this call was obtained: ${e instanceof Error ? e.message : String(e)}`,
      };
    }
    const runs =
      review.risk === 'low'
        ? review.authorisation !== 'explicitly_no'
        : review.risk === 'high' && review.authorisation === 'explicitly_yes';
    if (!runs)
      return {
        run: false,
        decidedBy: 'review',
        reason: `refused by the review: ${review.reason}`,
        review,
      };
    return { run: true, decidedBy: 'review', review };
  }
}
