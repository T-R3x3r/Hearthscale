/**
 * Surface commands: a tool body drives a tab on the session's executor
 * surface. The executor is the live attachment with commands that posted
 * the turn's newest user message, else the first such attachment that
 * read the session's entries; the binding lives in memory. Each command
 * goes to that attachment only, once, and only its answer counts. A
 * command with no executor waits, and the session reads
 * `requires_action`; a dispatched command whose executor ended settles
 * the tool call as unknown. Nothing here names an app.
 */
import { randomUUID } from 'node:crypto';
import {
  SURFACE_OPS,
  type SurfaceAttachment,
  type SurfaceCommand,
  type SurfaceOp,
  type SurfaceResult,
} from '@hearthscale/contract';
import type { Attachments } from '../authority/tokens.ts';
import type { EventBus } from '../session/bus.ts';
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
  log: LocalLog;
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
  answer(id: string, attachmentId: string, result: SurfaceResult): boolean {
    const held = this.pending.get(id);
    if (!held || held.executor === null) return false;
    if (held.executor !== attachmentId) throw new Error('the command went to another window');
    this.pending.delete(id);
    if (held.timer) clearTimeout(held.timer);
    if (result.error !== undefined) {
      held.reject(new Error(result.error));
      return true;
    }
    held.resolve(result);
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
}
