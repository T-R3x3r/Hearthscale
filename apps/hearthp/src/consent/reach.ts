/**
 * The root set a surface's own reads resolve against: every folder the
 * person granted any app, every app's workspace, and the paths a person
 * approved through a card since the daemon started. A read outside it
 * raises a `root` card outside any session, so the retry succeeds once
 * the card is answered; a deny-read path raises the card even inside.
 */
import { dirname, join } from 'node:path';
import type { AskOption, PrincipalRef } from '@hearthscale/contract';
import type { GrantStore } from '../authority/grants.ts';
import { isInside, isInsideAny } from '../tools/paths.ts';
import type { Asks } from './asks.ts';

export interface ReachOptions {
  grants: GrantStore;
  asks: Asks;
  denyRead: string[];
  /** `<data>/workspace`, whose folders every surface reads. */
  workspaceDir: string;
}

export type ReachVerdict = 'ok' | 'deny-read' | 'outside';

export class Reach {
  /** Paths a card approved once; cleared with the daemon. */
  private readonly approved = new Set<string>();
  /** The paths a card is open for, so one click raises one card. */
  private readonly asking = new Set<string>();

  constructor(private readonly options: ReachOptions) {}

  private granted(path: string): boolean {
    return this.options.grants
      .list()
      .some((g) => (g.right === 'fs.read' || g.right === 'fs.write') && isInside(path, g.subject));
  }

  /** Whether a surface may read the path now, without a card. */
  readable(path: string): boolean {
    if (this.approved.has(path)) return true;
    if (isInsideAny(path, this.options.denyRead)) return false;
    return isInside(path, this.options.workspaceDir) || this.granted(path);
  }

  /** Checks a read and raises the card behind a refusal. The card's yes
   *  approves the path once, or grants the folder to the window's app
   *  for good. */
  check(path: string, app: string, shape: 'file' | 'folder'): ReachVerdict {
    if (this.readable(path)) return 'ok';
    const denyRead = isInsideAny(path, this.options.denyRead);
    if (!this.asking.has(path)) {
      this.asking.add(path);
      const principal: PrincipalRef = { kind: 'app', id: app };
      const folder = shape === 'folder' ? path : dirname(path);
      const options: AskOption[] = [{ id: 'once', label: 'Open once' }];
      if (!denyRead) {
        options.push({
          id: 'always',
          label: `Always read ${folder}`,
          grant: { principal, right: 'fs.read', subject: folder, scope: 'always' },
        });
      }
      void this.options.asks
        .askOutside({
          kind: 'root',
          principal,
          chain: [principal],
          facts: { path, ...(denyRead && { denyRead: true as const }) },
          options,
        })
        .then((answer) => {
          if (answer.allow && answer.option === 'once') this.approved.add(path);
        })
        .finally(() => this.asking.delete(path));
    }
    return denyRead ? 'deny-read' : 'outside';
  }

  /** The refusal a route answers, in words the panel shows. */
  static words(verdict: Exclude<ReachVerdict, 'ok'>): string {
    return verdict === 'deny-read'
      ? 'This path holds credentials or another program’s secrets. Approve the card to open it.'
      : 'This path is outside every folder you have granted. Approve the card to open it.';
  }

  /** A path a surface's own dialog produced, remembered as approved. */
  approve(path: string): void {
    this.approved.add(path);
  }

  workspaceOf(app: string): string {
    return join(this.options.workspaceDir, app);
  }
}
