/**
 * The workspace each window reports. `PUT /workspace` takes a window's
 * whole report, which names installed apps by the surfaces their
 * manifests place in the rail or in a tab, and a conversation only on a
 * tab of its own app; the last report of each attachment is kept until
 * the attachment ends and framed as `workspace.changed`. From the reports
 * come the words an agent reads about the window that shows its
 * conversation, and the window an agent's `workspace_open` reaches.
 */
import { Hono } from 'hono';
import type {
  PlatformEvent,
  SurfaceDeclaration,
  WorkspaceReport,
  WorkspaceTab,
  WorkspaceTile,
} from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { Attachments } from '../authority/tokens.ts';
import type { SessionStore } from '../session/store/store.ts';

/** A window holds one to four tiles. */
const MAX_TILES = 4;

interface WorkspaceOptions {
  apps: AppCatalogue;
  store: SessionStore;
  attachments: Attachments;
  emit(event: PlatformEvent): void;
}

/** A surface a tile may show: one its manifest places in the rail or in
 *  a tab. */
function tabbed(surface: SurfaceDeclaration): boolean {
  return surface.placements.includes('rail') || surface.placements.includes('tab');
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Whether a value is an index into a list of `length`. */
function isIndex(value: unknown, length: number): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) < length;
}

export class Workspaces {
  /** The last report of each attachment, the newest last. */
  private readonly reports = new Map<string, WorkspaceReport>();

  constructor(private readonly options: WorkspaceOptions) {}

  /** Keeps a window's report and frames it; throws the reason a report
   *  is refused. */
  report(attachment: string, body: unknown): void {
    const report = this.checked(body);
    this.reports.delete(attachment);
    this.reports.set(attachment, report);
    this.options.emit({ type: 'workspace.changed', attachment, workspace: report });
  }

  ended(attachment: string): void {
    this.reports.delete(attachment);
  }

  /** What the window that shows a conversation holds, in the words an
   *  agent reads; null while no window shows it. */
  words(session: string): string | null {
    const shown = this.windowOf(session, () => true);
    if (!shown) return null;
    const { tiles, focus } = shown.report;
    const lines = [
      `The window that shows this conversation has ${tiles.length === 1 ? 'one tile' : `${tiles.length} tiles, left to right, then top to bottom`}. Tile ${focus + 1} has the focus.`,
    ];
    tiles.forEach((tile, index) => {
      const page = tile.active === null ? ' (a Hearthscale page in front)' : '';
      lines.push(`Tile ${index + 1}${page}:${tile.tabs.length === 0 ? ' no app' : ''}`);
      tile.tabs.forEach((tab, at) => {
        const marks = [
          ...(tile.active === at ? ['in front'] : []),
          ...(tab.session === session ? ['this conversation'] : []),
        ];
        lines.push(`- ${this.tabWords(tab)}${marks.length > 0 ? `: ${marks.join(', ')}` : ''}`);
      });
    });
    return lines.join('\n');
  }

  /** Asks the window that shows the conversation `from` to open an app's
   *  surface beside it; answers what it asked for, in words, or throws why
   *  it cannot, with the surfaces that can open. */
  open(from: string, app: string, surface: string): string {
    const shown = this.windowOf(from, (id) => this.options.attachments.hasStream(id));
    if (!shown)
      throw new Error('No window shows this conversation, so nothing can open beside it.');
    const record = this.options.apps.record(app);
    const declared = record?.manifest.surfaces?.find((s) => s.id === surface && tabbed(s));
    if (!record || !declared) {
      throw new Error(`${app} has no surface "${surface}" to open. ${this.openable()}`);
    }
    const refused = this.options.apps.runnable(app);
    if (refused) throw new Error(`${refused}. ${this.openable()}`);
    this.options.emit({
      type: 'workspace.open',
      to: shown.attachment,
      open: { app, surface, from },
    });
    return `The window opens ${record.manifest.name}, "${declared.title}" beside this conversation.`;
  }

  /** The window whose newest report shows a conversation, among the
   *  attachments `live` admits. */
  private windowOf(
    session: string,
    live: (attachment: string) => boolean,
  ): { attachment: string; report: WorkspaceReport } | null {
    for (const [attachment, report] of [...this.reports].reverse()) {
      if (!live(attachment)) continue;
      if (report.tiles.some((tile) => tile.tabs.some((tab) => tab.session === session))) {
        return { attachment, report };
      }
    }
    return null;
  }

  /** One tab as an agent reads it: the app's name, the surface's title,
   *  and the ids `workspace_open` takes. An app removed since the report
   *  is named by its id. */
  private tabWords(tab: WorkspaceTab): string {
    const manifest = this.options.apps.record(tab.app)?.manifest;
    const title = manifest?.surfaces?.find((s) => s.id === tab.surface)?.title ?? tab.surface;
    return `${manifest?.name ?? tab.app}, "${title}" (app ${tab.app}, surface ${tab.surface})`;
  }

  /** The surfaces an agent can open, in words. */
  private openable(): string {
    const choices = this.options.apps
      .records()
      .flatMap((record) =>
        this.options.apps.runnable(record.id) === null
          ? (record.manifest.surfaces ?? [])
              .filter(tabbed)
              .map(
                (s) => `app ${record.id}, surface ${s.id} (${record.manifest.name}, "${s.title}")`,
              )
          : [],
      );
    return choices.length > 0
      ? `The surfaces you can open are: ${choices.join('; ')}.`
      : 'No enabled app has a surface to open.';
  }

  /** The report a body makes, or the refusal of its first fault. */
  private checked(body: unknown): WorkspaceReport {
    if (!isObject(body) || !Array.isArray(body.tiles)) {
      throw new Refusal('invalid', 'the report is { tiles, focus }');
    }
    if (body.tiles.length === 0 || body.tiles.length > MAX_TILES) {
      throw new Refusal('invalid', `a window holds one to ${MAX_TILES} tiles`);
    }
    const tiles = body.tiles.map((tile, index) => this.tileOf(tile, index + 1));
    if (!isIndex(body.focus, tiles.length)) {
      throw new Refusal('invalid', '"focus" is the index of one of the tiles');
    }
    return { tiles, focus: body.focus };
  }

  private tileOf(value: unknown, number: number): WorkspaceTile {
    if (!isObject(value) || !Array.isArray(value.tabs)) {
      throw new Refusal('invalid', `tile ${number} is { tabs, active }`);
    }
    const tabs = value.tabs.map((tab) => this.tabOf(tab, number));
    if (value.active !== null && !isIndex(value.active, tabs.length)) {
      throw new Refusal(
        'invalid',
        `tile ${number}: "active" is the index of one of its tabs, or null`,
      );
    }
    return { tabs, active: value.active };
  }

  private tabOf(value: unknown, number: number): WorkspaceTab {
    if (!isObject(value) || typeof value.app !== 'string' || typeof value.surface !== 'string') {
      throw new Refusal('invalid', `tile ${number}: a tab is { app, surface, session? }`);
    }
    const { app, surface, session } = value;
    const manifest = this.options.apps.record(app)?.manifest;
    if (!manifest) throw new Refusal('invalid', `tile ${number}: no app "${app}" is installed`);
    if (!manifest.surfaces?.some((s) => s.id === surface && tabbed(s))) {
      throw new Refusal(
        'invalid',
        `tile ${number}: ${manifest.name} places no surface "${surface}" in the rail or a tab`,
      );
    }
    if (session === undefined) return { app, surface };
    if (typeof session !== 'string' || this.options.store.summary(session)?.app !== app) {
      throw new Refusal(
        'invalid',
        `tile ${number}: "${String(session)}" is no conversation of ${manifest.name}`,
      );
    }
    return { app, surface, session };
  }
}

/** `PUT /workspace`: the calling attachment's whole report. */
export function workspaceRoutes(workspaces: Workspaces): Hono<{ Variables: Variables }> {
  const app = new Hono<{ Variables: Variables }>();
  app.put('/', scoped('surface'), async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    workspaces.report(c.get('caller').attachment.id, body);
    return c.json({ reported: true });
  });
  return app;
}
