/**
 * The core's side of the app-host channel: JSON request/response over the
 * fork IPC pipe, with per-call deadlines. The channel is the app's
 * identity — nothing an app sends can name a different principal.
 */
import type { ChildProcess } from 'node:child_process';

export type RpcHandler = (params: never) => Promise<unknown> | unknown;

interface WireRequest {
  hs: 'req';
  id: number;
  method: string;
  params: unknown;
}

interface WireResponse {
  hs: 'res';
  id: number;
  ok: boolean;
  value?: unknown;
  error?: string;
}

export class HostRpc {
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }
  >();

  constructor(
    private readonly child: ChildProcess,
    private readonly handlers: Map<string, RpcHandler>,
  ) {
    child.on('message', (message) => void this.onMessage(message as WireRequest | WireResponse));
  }

  /** Rejects everything still in flight; the host died. */
  fail(reason: string): void {
    for (const [, waiter] of this.pending) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error(reason));
    }
    this.pending.clear();
  }

  call<T>(method: string, params: unknown, timeoutMs = 30_000): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out after ${timeoutMs} ms`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v as T);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
        timer,
      });
      this.send({ hs: 'req', id, method, params }, (error) => {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(error);
      });
    });
  }

  /** Writes one message to the host. A channel the host has closed hands
   *  the error to the callback, where a send without one would raise it on
   *  the child as an unhandled event and take the process down with it. */
  private send(message: WireRequest | WireResponse, onError: (error: Error) => void): void {
    this.child.send(message, (error) => {
      if (error) onError(error);
    });
  }

  private async onMessage(message: WireRequest | WireResponse): Promise<void> {
    if (!message || typeof message !== 'object') return;
    if (message.hs === 'res') {
      const waiter = this.pending.get(message.id);
      if (!waiter) return;
      this.pending.delete(message.id);
      if (message.ok) waiter.resolve(message.value);
      else waiter.reject(new Error(message.error ?? 'the app host reported an error'));
      return;
    }
    if (message.hs !== 'req') return;
    const handler = this.handlers.get(message.method);
    try {
      if (!handler) throw new Error(`capability.denied: no method ${message.method}`);
      const value = await handler(message.params as never);
      this.send({ hs: 'res', id: message.id, ok: true, value: value ?? null }, () => {});
    } catch (e) {
      this.send(
        {
          hs: 'res',
          id: message.id,
          ok: false,
          error: e instanceof Error ? e.message : String(e),
        },
        () => {},
      );
    }
  }
}
