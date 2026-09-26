/**
 * The root set a surface's own reads of a repository resolve against:
 * every folder and file the person granted any app, every app's
 * workspace, every root a session of the window's app reaches with the
 * folders and files attached to those sessions, and the paths a person
 * approved through a card since the daemon started. A read outside it
 * raises a `root` card outside any session, so the retry succeeds once
 * the card is answered. A path in the deny-read set is refused in words,
 * with no card.
 */
import { dirname } from 'node:path';
import type { AskOption, PrincipalRef, SessionRoot } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { GrantStore } from '../authority/grants.ts';
import { rootHolds, type Roots } from '../session/roots.ts';
import type { SessionStore } from '../session/store/store.ts';
import { isInside, isInsideAny } from '../tools/paths.ts';
import type { Asks } from './asks.ts';

export interface ReachOptions {
  grants: GrantStore;
  asks: Asks;
  roots: Roots;
  store: SessionStore;
  catalogue: AppCatalogue;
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

  /** The roots the app's sessions reach, with what is attached to them. */
  private rootsOf(app: string): SessionRoot[] {
    const agent = this.options.catalogue.agentOf(app, 'agent');
    if (typeof agent === 'string') return [];
    const { store } = this.options;
    const attached = [...store.list({ app }), ...store.list({ app, archived: true })].flatMap(
      (s) => s.roots,
    );
    return this.options.roots.rootsFor(app, agent.agent, attached);
  }

  /** Checks a read and raises the card behind a refusal of a path outside
   *  the root set. The card's yes approves the path once, or grants the
   *  folder to the window's app for good. */
  check(path: string, app: string, shape: 'file' | 'folder'): ReachVerdict {
    if (isInsideAny(path, this.options.denyRead)) return 'deny-read';
    if (
      this.approved.has(path) ||
      isInside(path, this.options.workspaceDir) ||
      this.granted(path) ||
      this.rootsOf(app).some((root) => rootHolds(root, path))
    ) {
      return 'ok';
    }
    if (!this.asking.has(path)) {
      this.asking.add(path);
      const principal: PrincipalRef = { kind: 'app', id: app };
      const folder = shape === 'folder' ? path : dirname(path);
      const options: AskOption[] = [
        { id: 'once', label: 'Open once' },
        {
          id: 'always',
          label: `Always read ${folder}`,
          grant: { principal, right: 'fs.read', subject: folder, scope: 'always' },
        },
      ];
      void this.options.asks
        .askOutside({
          kind: 'root',
          principal,
          chain: [principal],
          facts: { path, shape },
          options,
        })
        .then((answer) => {
          if (answer.allow && answer.option === 'once') this.approved.add(path);
        })
        .finally(() => this.asking.delete(path));
    }
    return 'outside';
  }

  /** The refusal a route answers, in words the panel shows. */
  static words(verdict: Exclude<ReachVerdict, 'ok'>): string {
    return verdict === 'deny-read'
      ? DENY_READ_WORDS
      : 'This path is outside every folder you have granted. Approve the card to open it.';
  }

  /** A path a surface's own dialog produced, remembered as approved. */
  approve(path: string): void {
    this.approved.add(path);
  }
}

/** The refusal of a path in the deny-read set, as a panel shows it. */
export const DENY_READ_WORDS =
  'This path holds credentials or another program’s secrets, so it is not opened.';
