/**
 * The window's side of the usage events. The person's own acts are
 * recorded where they happen; this file holds the rules they share (the
 * id an event names a package by, the words of a level and of an answer)
 * and the hook that records what the platform reports on the event
 * stream while the window is attached: packages that arrive, change,
 * leave, start or stop, by the person or by the platform, conversations
 * that start and messages that are sent, whoever sent them. The main
 * process adds the rest of each event, checks it and queues it.
 */
import { useEffect, useRef } from 'react';
import {
  UNLISTED_PACKAGE_IDS,
  manifestKind,
  type AppRecord,
  type Ask,
  type AskAnswer,
  type ConnectorInfo,
  type Entry,
  type MarketListing,
  type ModelsAnswer,
  type PermissionLevel,
} from '@hearthscale/contract';
import type { DesktopRecord } from '../../../shared/telemetry.ts';
import { client } from '../platform.ts';
import type { PlatformState } from './platform.ts';
import type { TabContent } from './workspace/model.ts';

const [DEV, UNLISTED] = UNLISTED_PACKAGE_IDS;

/** Hands one act of the person's own to the main process. */
export function record(recorded: DesktopRecord): void {
  window.hearthscale.telemetry.record(recorded);
}

/** Records the person's change of a setting. */
export function settingChanged(
  properties: Extract<DesktopRecord, { event: 'setting_changed' }>['properties'],
): void {
  record({ event: 'setting_changed', properties });
}

/** Whether the Marketplace lists a package or put it on this computer. */
const listed = (id: string, listing: MarketListing | null) =>
  listing !== null && (listing.installed.includes(id) || listing.entries.some((e) => e.id === id));

/** The id a usage event names an app by: `dev` for one linked for
 *  development, its own for one the Marketplace lists, else `unlisted`. */
function appIdOf(id: string, apps: AppRecord[], listing: MarketListing | null): string {
  if (apps.find((a) => a.id === id)?.dev) return DEV;
  return listed(id, listing) ? id : UNLISTED;
}

/** The Marketplace's catalogue as this computer holds it; null while the
 *  platform does not answer. */
const readListing = (): Promise<MarketListing | null> => client.market.list().catch(() => null);

/** Records that the person opened an app from the rail, a tab or the
 *  launcher. */
export function appOpened(app: string, from: 'rail' | 'tab' | 'launcher', apps: AppRecord[]): void {
  void readListing().then((listing) =>
    record({ event: 'app_opened', properties: { app_id: appIdOf(app, apps, listing), from } }),
  );
}

/** A level by the words of the CLI. */
function levelWord(level: PermissionLevel): 'supervised' | 'auto' | 'full' | 'bypass' {
  return level === 'manual' ? 'supervised' : level === 'skip' ? 'full' : level;
}

/** Records the person's change of the global level, or of one app's
 *  own, where null hands the app back to the global level. */
export function levelChanged(ofApp: boolean, level: PermissionLevel | null): void {
  if (ofApp) {
    settingChanged({ setting: 'app_level', value: level === null ? 'global' : levelWord(level) });
    return;
  }
  const word = level === null ? null : levelWord(level);
  if (word && word !== 'bypass') settingChanged({ setting: 'level', value: word });
}

/** The kinds of card that ask for a permission. */
const APPROVALS = new Set<string>([
  'tool',
  'root',
  'terminal',
  'sandbox.violation',
  'connector.tools',
  'app.dev',
]);

/** The record of a person's answer to a card that asks for a permission,
 *  at the level the card's app runs at; null for a card of any other
 *  kind, and for the pick of a folder or a file. */
export function approvalAnswered(
  ask: Ask,
  answer: AskAnswer,
  level: PermissionLevel,
): DesktopRecord | null {
  if (!APPROVALS.has(ask.kind)) return null;
  const option = ask.options.find((o) => o.id === answer.option);
  if (option?.pick) return null;
  const scope = option?.grant?.scope;
  return {
    event: 'approval_answered',
    properties: {
      level: levelWord(level),
      answer: !answer.allow ? 'no' : scope === 'session' || scope === 'always' ? scope : 'once',
    },
  };
}

/** The kind of a tab, as `tab_opened` names it. */
export function tabKind(tab: TabContent) {
  if (tab.kind === 'app') return 'conversation' as const;
  if (tab.kind === 'page') return tab.page.kind;
  return tab.kind;
}

/** The record of a package change, with the version where its id is the
 *  Marketplace's own. */
function packageRecord(
  event: 'package_installed' | 'package_removed' | 'package_enabled' | 'package_disabled',
  id: string,
  kind: 'app' | 'headless' | 'connector',
  version: string | undefined,
  source: 'marketplace' | 'dev' | 'folder' | 'address',
  listing: MarketListing | null,
): DesktopRecord {
  const packageId = source === 'dev' ? DEV : listed(id, listing) ? id : UNLISTED;
  return {
    event,
    properties: {
      package_id: packageId,
      kind,
      package_source: source,
      ...(packageId === id && version && { version }),
    },
  };
}

/** The catalogue as it was before a change and as it is after it: a
 *  package that left is named as the catalogue named it before. */
interface Listings {
  before: MarketListing | null;
  now: MarketListing | null;
}

/** Records a theme folder of the person's own that arrived or left in
 *  their themes folder, or a Marketplace theme that left it; the main
 *  process records a Marketplace theme it puts in place. */
export function themeChanged(event: 'package_installed' | 'package_removed', folder: string): void {
  const listed = window.hearthscale.marketThemes().find((t) => t.folder === folder);
  record({
    event,
    properties: listed
      ? {
          package_id: folder,
          kind: 'theme',
          package_source: 'marketplace',
          version: listed.version,
        }
      : { package_id: UNLISTED, kind: 'theme', package_source: 'folder' },
  });
}

/** What changed between two readings of the catalogue: an app that
 *  arrived or was updated, left, started or stopped. A dev-link's
 *  rebuilds are no update. */
function appChanges(
  before: Map<string, AppRecord>,
  now: AppRecord[],
  listings: Listings,
): DesktopRecord[] {
  const of = (app: AppRecord, event: Parameters<typeof packageRecord>[0], listing = listings.now) =>
    packageRecord(
      event,
      app.id,
      manifestKind(app.manifest),
      app.manifest.version,
      app.dev ? 'dev' : listing?.installed.includes(app.id) ? 'marketplace' : 'folder',
      listing,
    );
  const changes: DesktopRecord[] = [];
  for (const app of now) {
    const was = before.get(app.id);
    if (!was || (!app.dev && was.revision !== app.revision))
      changes.push(of(app, 'package_installed'));
    if (app.state === 'enabled' && was?.state !== 'enabled')
      changes.push(of(app, 'package_enabled'));
    if (app.state === 'disabled' && was?.state === 'enabled')
      changes.push(of(app, 'package_disabled'));
  }
  for (const [id, was] of before) {
    if (!now.some((a) => a.id === id)) changes.push(of(was, 'package_removed', listings.before));
  }
  return changes;
}

/** What changed between two readings of the connectors. */
function connectorChanges(
  before: Map<string, ConnectorInfo>,
  now: ConnectorInfo[],
  listings: Listings,
): DesktopRecord[] {
  const of = (
    c: ConnectorInfo,
    event: Parameters<typeof packageRecord>[0],
    listing = listings.now,
  ) =>
    packageRecord(
      event,
      c.config.id,
      'connector',
      undefined,
      listing?.installed.includes(c.config.id)
        ? 'marketplace'
        : c.config.transport.kind === 'http'
          ? 'address'
          : 'folder',
      listing,
    );
  const changes: DesktopRecord[] = [];
  for (const c of now) {
    const was = before.get(c.config.id);
    if (!was) changes.push(of(c, 'package_installed'));
    if (c.config.enabled && !was?.config.enabled) changes.push(of(c, 'package_enabled'));
    if (!c.config.enabled && was?.config.enabled) changes.push(of(c, 'package_disabled'));
  }
  for (const [id, was] of before) {
    if (!now.some((c) => c.config.id === id))
      changes.push(of(was, 'package_removed', listings.before));
  }
  return changes;
}

/** Where the card a turn runs on answers, as `message_sent` names it:
 *  this computer's Server or another computer's, with the Server's id
 *  where it gave one, or any other provider; null for a card the models
 *  answer does not hold. */
function placeOf(card: string, models: ModelsAnswer | null) {
  const provider = models?.providers.find(
    (p) => p.id === models.cards.find((c) => c.id === card)?.provider,
  );
  if (!provider) return null;
  if (provider.kind !== 'hearthd') return { model_location: 'provider' as const };
  return {
    model_location: provider.remote ? ('another_computer' as const) : ('this_computer' as const),
    ...(provider.serverId && { server_id: provider.serverId }),
  };
}

/** Records what the event stream reports while the window is attached. */
export function useUsageEvents(platform: PlatformState): void {
  const { apps, catalogued, models, subscribeTurn } = platform;
  const live = useRef({ apps, models });
  live.current = { apps, models };
  /** The catalogue as read last, and a reading of it now beside it. */
  const listing = useRef<MarketListing | null>(null);
  const relist = useRef(async (): Promise<Listings> => {
    const before = listing.current;
    const now = (await readListing()) ?? before;
    listing.current = now;
    return { before: before ?? now, now };
  });

  // The catalogue's first reading is where the comparison starts; every
  // later reading records what moved since the one before.
  const seenApps = useRef<Map<string, AppRecord> | null>(null);
  useEffect(() => {
    if (!catalogued) return;
    const before = seenApps.current;
    seenApps.current = new Map(apps.map((a) => [a.id, a]));
    void relist.current().then((listings) => {
      if (!before) return;
      for (const change of appChanges(before, apps, listings)) record(change);
    });
  }, [apps, catalogued]);

  const seenConnectors = useRef<Map<string, ConnectorInfo> | null>(null);
  useEffect(() => {
    const read = () =>
      void client.connectors
        .list()
        .then(async (now) => {
          const before = seenConnectors.current;
          seenConnectors.current = new Map(now.map((c) => [c.config.id, c]));
          if (!before) return;
          for (const change of connectorChanges(before, now, await relist.current())) {
            record(change);
          }
        })
        .catch(() => {});
    read();
    return subscribeTurn((event) => {
      if (event.type === 'connector.changed' || event.type === 'resync') read();
    });
  }, [subscribeTurn]);

  // A message to a conversation, from the person, a view or an app, not
  // from an agent or the platform, and not to an agent's helper; the
  // first message of a conversation starts it.
  useEffect(() => {
    const started = new Set<string>();
    const entered = async (entry: Entry) => {
      if (entry.type !== 'user.message' || entry.origin === 'agent' || entry.origin === 'core')
        return;
      const session = await client.sessions.get(entry.session).catch(() => null);
      if (!session || session.spawnedBy) return;
      const { now } = await relist.current();
      const app_id = appIdOf(session.app, live.current.apps, now);
      if (entry.parent === null && !started.has(session.id)) {
        started.add(session.id);
        record({ event: 'conversation_started', properties: { app_id } });
      }
      const card = session.effective.card;
      const place = card && placeOf(card, live.current.models);
      if (place) record({ event: 'message_sent', properties: { app_id, ...place } });
    };
    return subscribeTurn((event) => {
      if (event.type === 'entry') void entered(event.entry);
      if (event.type === 'authority.appended' || event.type === 'resync') {
        window.hearthscale.telemetry.account(null);
      }
    });
  }, [subscribeTurn]);
}
