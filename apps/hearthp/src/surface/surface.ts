/**
 * Surface commands: a tool body drives a tab on the session's executor
 * surface. The executor is the live attachment with commands that posted
 * the turn's newest user message, else the first such attachment that
 * read the session's entries; the binding lives in memory. Each command
 * goes to that attachment only, once, and only its answer counts. A
 * command with no executor waits, and the session reads
 * `requires_action`; a dispatched command whose executor ended settles
 * the tool call as unknown. A page answered on an authenticated origin
 * climbs the ladder for the `origin` right before the body sees it.
 * Nothing here names an app.
 */
import { randomUUID } from 'node:crypto';
import {
  SURFACE_OPS,
  type AskOption,
  type PermissionLevel,
  type PrincipalRef,
  type ReviewRecord,
  type SurfaceAttachment,
  type SurfaceCommand,
  type SurfaceOp,
  type SurfaceResult,
} from '@hearthscale/contract';
import type { Attachments } from '../authority/tokens.ts';
import type { GrantStore } from '../authority/grants.ts';
import type { LevelStore } from '../authority/levels.ts';
import type { EventBus } from '../session/bus.ts';
import type { Asks } from '../consent/asks.ts';
import type { LocalLog } from '../boot/log.ts';
import type { SessionStore } from '../session/store/store.ts';
import type { RunningCall } from '../apps/hosts.ts';

/** How long an executor may take over one command. */
const COMMAND_MS = 120_000;

/** The executor that held a dispatched command ended before it answered. */
export class ExecutorLost extends Error {
  constructor() {
    super('the window that ran this call closed before it answered');
    this.name = 'ExecutorLost';
  }
}

export interface SurfaceOptions {
  attachments: Attachments;
  bus: EventBus;
  store: SessionStore;
  grants: GrantStore;
  levels: LevelStore;
  asks: Asks;
  log: LocalLog;
  /** One reviewer turn for an action in words; throws where no review
   *  could be obtained. */
  review(app: string, session: string, action: string, signal: AbortSignal): Promise<ReviewRecord>;
}

interface Pending {
  command: SurfaceCommand;
  call: RunningCall;
  /** The attachment the command went to; null while it waits for one. */
  executor: string | null;
  resolve: (result: SurfaceResult) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout | null;
}

export class Surface {
  private readonly executors = new Map<string, string>();
  private readonly pending = new Map<string, Pending>();

  constructor(private readonly options: SurfaceOptions) {}

  /** A window posted a message: it runs the session's commands from now. */
  noteMessage(session: string, attachment: SurfaceAttachment | null): void {
    if (!this.canExecute(attachment)) return;
    this.executors.set(session, attachment.id);
    this.dispatchWaiting(session);
  }

  /** A window read the session's entries: it runs the session's commands
   *  while no executor is live. */
  noteReader(session: string, attachment: SurfaceAttachment | null): void {
    if (!this.canExecute(attachment) || this.liveExecutor(session)) return;
    this.executors.set(session, attachment.id);
    this.dispatchWaiting(session);
  }

  /** An attachment that draws cards and holds an open event stream: a
   *  command sent to one with no stream would reach nothing. */
  private canExecute(attachment: SurfaceAttachment | null): attachment is SurfaceAttachment {
    return attachment?.commands === true && this.options.attachments.hasStream(attachment.id);
  }

  /** An attachment ended: its dispatched commands settle unknown, and the
   *  sessions it ran commands for wait for the next window. */
  ended(attachmentId: string): void {
    for (const [session, id] of this.executors) {
      if (id === attachmentId) this.executors.delete(session);
    }
    for (const [id, held] of this.pending) {
      if (held.executor !== attachmentId) continue;
      this.pending.delete(id);
      if (held.timer) clearTimeout(held.timer);
      this.options.store.releaseCall(held.command.session, held.command.callId);
      const lost = new ExecutorLost();
      held.call.lostExecutor = lost;
      held.reject(lost);
    }
  }

  /** One command from a tool body, answered by the executor or failed
   *  with the reason. */
  dispatch(
    call: RunningCall,
    app: string,
    op: string,
    args: Record<string, unknown>,
  ): Promise<SurfaceResult> {
    const session = call.context.session;
    if (!session) return Promise.reject(new Error('surface.command runs inside a session'));
    if (!SURFACE_OPS.includes(op as SurfaceOp)) {
      return Promise.reject(
        new Error(`"${op}" is not a surface command; the set is ${SURFACE_OPS.join(', ')}`),
      );
    }
    const command: SurfaceCommand = {
      id: randomUUID(),
      session,
      app,
      callId: call.callId,
      op: op as SurfaceOp,
      args,
    };
    return new Promise<SurfaceResult>((resolve, reject) => {
      const held: Pending = { command, call, executor: null, resolve, reject, timer: null };
      this.pending.set(command.id, held);
      const onAbort = () => {
        if (!this.pending.has(command.id)) return;
        this.pending.delete(command.id);
        if (held.timer) clearTimeout(held.timer);
        if (held.executor === null) this.options.store.releaseCall(session, command.callId);
        reject(new Error('the call was cancelled'));
      };
      call.signal.addEventListener('abort', onAbort, { once: true });
      const executor = this.liveExecutor(session);
      if (executor) this.send(held, executor);
      else {
        this.options.store.holdCall(session, command.callId);
        void this.options.log.write(
          `app:${app}`,
          'info',
          `a ${op} command waits for a window to read session ${session.slice(0, 8)}`,
        );
      }
    });
  }

  /** The executor's answer; false when no such command is open. Only the
   *  attachment the command went to may answer it. */
  async answer(id: string, attachmentId: string, result: SurfaceResult): Promise<boolean> {
    const held = this.pending.get(id);
    if (!held || held.executor === null) return false;
    if (held.executor !== attachmentId) throw new Error('the command went to another window');
    this.pending.delete(id);
    if (held.timer) clearTimeout(held.timer);
    if (result.error !== undefined) {
      held.reject(new Error(result.error));
      return true;
    }
    const refusal = await this.originGate(held, result).catch(
      (e: unknown) => `refused: ${e instanceof Error ? e.message : String(e)}`,
    );
    if (refusal) held.reject(new Error(refusal));
    else held.resolve(result);
    return true;
  }

  private liveExecutor(session: string): string | null {
    const id = this.executors.get(session);
    if (!id) return null;
    if (this.canExecute(this.options.attachments.get(id))) return id;
    this.executors.delete(session);
    return null;
  }

  private send(held: Pending, executor: string): void {
    held.executor = executor;
    held.timer = setTimeout(() => {
      if (!this.pending.has(held.command.id)) return;
      this.pending.delete(held.command.id);
      held.reject(new Error(`the window did not answer the ${held.command.op} command in time`));
    }, COMMAND_MS);
    this.options.bus.emit({ type: 'surface.command', command: held.command, to: executor });
  }

  private dispatchWaiting(session: string): void {
    const executor = this.liveExecutor(session);
    if (!executor) return;
    for (const held of this.pending.values()) {
      if (held.executor !== null || held.command.session !== session) continue;
      this.options.store.releaseCall(session, held.command.callId);
      this.send(held, executor);
    }
  }

  /** A page on an origin the person is signed in to: Full access runs,
   *  Auto reviews, Supervised asks once per origin and a yes mints the
   *  `origin` right. The answer is the refusal, or null to hand the page
   *  over. */
  private async originGate(held: Pending, result: SurfaceResult): Promise<string | null> {
    const { origin, authenticated } = result;
    if (!origin || !authenticated) return null;
    const { app, session, callId } = held.command;
    const principal: PrincipalRef = { kind: 'app', id: app };
    const context = held.call.context;
    if (this.options.grants.covers(principal, 'origin', origin, context.authoritySession))
      return null;
    const level: PermissionLevel = this.options.levels.levelFor(app);
    if (level === 'skip') return null;
    if (level === 'auto') {
      const review = await this.options.review(
        app,
        session,
        `Read a page on ${origin}, where the person is signed in, through a ${held.command.op} command of the browser`,
        held.call.signal,
      );
      const runs =
        review.risk === 'low'
          ? review.authorisation !== 'explicitly_no'
          : review.risk === 'high' && review.authorisation === 'explicitly_yes';
      return runs ? null : `refused by the review: ${review.reason}`;
    }
    const options: AskOption[] = [
      { id: 'once', label: 'Allow once' },
      {
        id: 'session',
        label: `Read ${origin} for this session`,
        grant: { principal, right: 'origin', subject: origin, scope: 'session' },
      },
      {
        id: 'always',
        label: `Always read ${origin}`,
        grant: { principal, right: 'origin', subject: origin, scope: 'always' },
      },
    ];
    const resolution = await this.options.asks.ask({
      session,
      authoritySession: context.authoritySession ?? session,
      turn: context.turn ?? '',
      callId,
      kind: 'origin',
      principal,
      chain: context.chain.length > 0 ? context.chain : [principal],
      facts: { origin },
      options,
      origin: context.origin,
      signal: held.call.signal,
    });
    return resolution.allow ? null : `refused: the person did not allow reading ${origin}`;
  }
}
