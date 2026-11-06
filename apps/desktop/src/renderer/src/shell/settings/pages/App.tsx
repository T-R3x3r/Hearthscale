/**
 * One installed app's page: its state with the Enable or Disable press,
 * the review of facts an update added, the quarantine and its Enable, its
 * own settings, the facts the person agreed to, the model of each kind it
 * runs, its permission level and grants, its MCP servers, the services
 * it signed in to, the secrets its bundled MCP servers name, the rooms it
 * is in, the connectors and headless apps attached to it, its triggers,
 * its file readers, the conversations it may start in other apps, the
 * environment it runs in, what it offers to other apps, its archived and
 * stored conversations, and the removal.
 */
import { Fragment, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  AppEnvironment,
  AppRecord,
  AppServerInfo,
  AppSignIn,
  ConnectorInfo,
  Grant,
  LevelState,
  MarketListing,
  ModelKind,
  ModelsAnswer,
  ReaderClaim,
  Room,
  Session,
  TriggerDeclaration,
} from '@hearthscale/contract';
import { manifestKind } from '@hearthscale/contract';
import {
  AppIcon,
  Button,
  ChatIcon,
  CloseGlyph,
  DownloadGlyph,
  FactRow,
  HammerGlyph,
  InfoRow,
  KeyRecorder,
  LaptopGlyph,
  ListRow,
  LockClosedGlyph,
  MarketGlyph,
  ModelAvatar,
  ModelPicker,
  PersonGlyph,
  PowerGlyph,
  SettingsActions,
  SettingsCard,
  SettingsHeader,
  SettingsNote,
  SettingsSection,
  SettingsSelect,
  ShellConfirm,
  SkillsGlyph,
  StatusWord,
  Toggle,
  ToggleRow,
  TrashGlyph,
  modelKindWords,
  percentWords,
  reviewLines,
  serviceOf,
  sizeWords,
  type ModelPickerKind,
} from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { PlatformEvents, usePlatformEvent } from '../../../events.ts';
import { AppMark } from '../../AppMark.tsx';
import { AppConsentRow, AppStateRow } from '../../appFacts.tsx';
import { useShell } from '../../context.ts';
import { acceleratorOf, keysShown, keysTogether, mouseButtonOf } from '../../triggers.ts';
import { pairedServers, usePairedAsks } from '../../pairedAsks.ts';
import { settingChanged } from '../../telemetry.ts';
import { kindWords, listed, plural, problemWords, runningWords, shortDate } from '../../words.ts';
import { AppSettings } from '../AppSettings.tsx';
import { ArchiveSection } from '../ArchiveSection.tsx';
import { ConnectorMark } from '../ConnectorMark.tsx';
import { SpeechHardware, SpeechRows } from '../SpeechModels.tsx';
import { GrantGroups, shortPath } from '../GrantGroups.tsx';
import { LevelRow } from '../LevelRow.tsx';
import { SecretsSection } from '../SecretsSection.tsx';
import { ServerStateWord } from '../ServerState.tsx';

/** How far this computer keeps the app apart, in words. A `vm` app does
 *  not run: Hearthscale provides no virtual machine. */
function apartWords(environment: AppEnvironment): string {
  if (environment.kind === 'vm')
    return 'Needs a virtual machine, which Hearthscale does not provide';
  const { enforces } = environment;
  const open = [
    !enforces.files && 'it can reach your files',
    !enforces.network && 'its backend runs outside the fence',
    !enforces.children && 'the programs it starts run unconfined',
  ].filter((words) => words !== false);
  if (open.length === 0) return 'Runs apart from your files and other apps';
  return `Not fully kept apart on this computer: ${listed(open)}.${enforces.reason ? ` ${enforces.reason}` : ''}`;
}

/** What the app may reach on the network, in words: the hosts its
 *  manifest declares, which its backend reaches only through the
 *  platform's relay and its views only through the window. */
function reachWords(environment: AppEnvironment): string {
  return environment.network.length
    ? `Can reach: ${environment.network.join(', ')}`
    : 'Can reach no website';
}

export function AppPage({
  app,
  apps,
  onChanged,
  onRemoved,
  onIntroduction,
  onMarket,
}: {
  app: AppRecord;
  /** The installed apps, which name the recommended entries and the apps
   *  this one can reach. */
  apps: AppRecord[];
  /** The catalogue changed: the page's record is read again by its owner. */
  onChanged: () => void;
  /** The app is gone; what it left behind is listed elsewhere. */
  onRemoved: () => void;
  /** Shows the app's introduction again. */
  onIntroduction: () => void;
  /** Opens the Marketplace on one entry. */
  onMarket: (id: string) => void;
}) {
  const id = app.id;
  const [environment, setEnvironment] = useState<AppEnvironment | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [levels, setLevels] = useState<LevelState | null>(null);
  /** The app's conversations, the archived ones too, which the delete
   *  below removes with the rest. */
  const [sessions, setSessions] = useState<Session[]>([]);
  const [readers, setReaders] = useState<ReaderClaim[]>([]);
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [listing, setListing] = useState<MarketListing | null>(null);
  const [models, setModels] = useState<ModelsAnswer | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [doomed, setDoomed] = useState<'remove' | 'sessions' | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    void client.apps
      .environment(id)
      .then(setEnvironment)
      .catch(() => setEnvironment(null));
    void client.grants
      .list()
      .then((all) =>
        setGrants(all.filter((g) => g.principal.kind === 'app' && g.principal.id === id)),
      )
      .catch(() => {});
    void client.levels
      .get()
      .then(setLevels)
      .catch(() => {});
    void Promise.all([
      client.sessions.list({ app: id }),
      client.sessions.list({ app: id, archived: true }),
    ])
      .then(([active, archived]) => setSessions([...active, ...archived]))
      .catch(() => {});
    void client.readers
      .list()
      .then((all) => setReaders(all.filter((r) => r.app === id)))
      .catch(() => {});
    void client.connectors
      .list()
      .then(setConnectors)
      .catch(() => {});
  }, [id]);
  useEffect(refresh, [refresh]);
  const readModels = useCallback(() => {
    void client.models
      .list()
      .then(setModels)
      .catch(() => {});
  }, []);
  useEffect(readModels, [readModels]);
  useEffect(() => {
    void client.market
      .list()
      .then(setListing)
      .catch(() => {});
  }, []);
  usePlatformEvent(
    [
      'grant.changed',
      'level.changed',
      'session.changed',
      'session.deleted',
      'reader.changed',
      'app.changed',
      'connector.changed',
    ],
    refresh,
  );
  usePlatformEvent(['provider.changed', 'app.changed'], readModels);

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setNotice(null);
    try {
      await work();
      onChanged();
    } catch (e) {
      setNotice(problemWords(e));
    } finally {
      setBusy(false);
    }
  };

  const manifest = app.manifest;
  /** A recommended id by the name a person knows it by. */
  const nameOf = (other: string) =>
    connectors.find((c) => c.config.id === other)?.config.name ??
    apps.find((a) => a.id === other)?.manifest.name ??
    listing?.entries.find((e) => e.id === other)?.name ??
    other;
  const delisted =
    listing !== null &&
    listing.fetchedAt !== null &&
    listing.installed.includes(id) &&
    !listing.entries.some((e) => e.id === id);
  const bytes = sessions.reduce((n, s) => n + s.bytes, 0);
  const agentApps = apps.filter(
    (a) => a.id !== id && a.state === 'enabled' && a.manifest.agent !== undefined,
  );
  const offersTools = manifest.capabilities?.tools ?? [];
  const offersSkills = (manifest.capabilities?.skills ?? []).length > 0;
  const kinds = modelKinds(app, models);

  return (
    <>
      <SettingsHeader
        plate={
          <span className="hs-settings-plate">
            <AppMark app={app} size={34} />
          </span>
        }
        name={manifest.name}
        sub={manifest.description}
        action={
          app.state === 'enabled' ? (
            <Button
              icon={<PowerGlyph size={13} />}
              disabled={busy}
              onClick={() => void act(() => client.apps.disable(id))}
            >
              Disable
            </Button>
          ) : app.state === 'disabled' ? (
            <Button
              variant="primary"
              icon={<PowerGlyph size={13} />}
              disabled={busy}
              onClick={() => void act(() => client.apps.enable(app))}
            >
              Enable
            </Button>
          ) : undefined
        }
      />

      {app.state === 'needs-review' && app.review && (
        <SettingsCard>
          <SettingsNote>
            This app asks for more than you approved:
            <ul className="hs-app-review">
              {reviewLines(app.review, manifest, nameOf).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </SettingsNote>
          <SettingsActions>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void act(() => client.apps.enable(app))}
            >
              Accept and enable
            </Button>
          </SettingsActions>
        </SettingsCard>
      )}
      {app.state === 'quarantined' && (
        <SettingsCard>
          <SettingsNote>{app.reason}. Enabling it again clears the quarantine.</SettingsNote>
          <SettingsActions>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void act(() => client.apps.enable(app))}
            >
              Enable
            </Button>
          </SettingsActions>
        </SettingsCard>
      )}
      {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}

      {models && kinds.includes('transcription') && (
        <ModelSection app={app} models={models} kinds={kinds} onRead={readModels} />
      )}

      {manifest.settings && <AppSettings app={app} declared={manifest.settings} />}

      {models && kinds.length > 0 && !kinds.includes('transcription') && (
        <ModelSection app={app} models={models} kinds={kinds} onRead={readModels} />
      )}

      <SettingsSection>Information</SettingsSection>
      <SettingsCard>
        <AppStateRow app={app} />
        {app.reason && app.state !== 'quarantined' && (
          <FactRow label={app.available ? 'Reason' : 'Cannot run here'} value={app.reason} />
        )}
        <FactRow label="Type" value={kindWords(manifest)} />
        <FactRow label="Version" value={manifest.version} />
        {app.devPath && (
          <FactRow label="Linked from" value={<span className="hs-mono">{app.devPath}</span>} />
        )}
        {delisted && (
          <FactRow
            label="Marketplace"
            value={<StatusWord tone="warn">No longer listed in the Marketplace</StatusWord>}
          />
        )}
        <AppConsentRow app={app} nameOf={nameOf} />
        {app.state === 'found' && (
          <SettingsActions>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void act(() => client.apps.enable(app))}
            >
              Enable {manifest.name}
            </Button>
          </SettingsActions>
        )}
        {manifest.onboarding && app.state === 'enabled' && (
          <InfoRow
            id="introduction"
            title="Show introduction"
            sub="The cards this app shows when it is first opened."
            value={<Button onClick={onIntroduction}>Show</Button>}
          />
        )}
      </SettingsCard>

      {app.state === 'enabled' && levels && (
        <>
          <SettingsSection>Permissions</SettingsSection>
          <SettingsCard>
            {manifest.agent && (
              <LevelRow app={{ id, name: manifest.name }} levels={levels} bypass />
            )}
            <GrantGroups app={id} apps={apps} />
            <SettingsActions>
              <Button
                variant="danger"
                icon={<LockClosedGlyph size={13} />}
                disabled={busy || grants.length === 0}
                onClick={() => void act(() => client.apps.revoke(id))}
              >
                Revoke every permission of this app
              </Button>
            </SettingsActions>
          </SettingsCard>
        </>
      )}

      {app.state === 'enabled' && manifest.mcp && (
        <ServersSection app={app} busy={busy} act={act} />
      )}
      {manifest.mcp?.some((server) => 'url' in server) && (
        <SignInSection app={app} busy={busy} act={act} />
      )}
      {manifest.mcp?.some((server) => 'entry' in server && server.env?.length) && (
        <SecretsSection of="apps" id={app.id} busy={busy} act={act} />
      )}

      {app.state === 'enabled' && manifest.uses?.includes('peers') && (
        <RoomsSection app={app} busy={busy} act={act} />
      )}

      {app.state === 'enabled' && (
        <ConnectorSection
          app={app}
          connectors={connectors}
          listing={listing}
          busy={busy}
          act={act}
          onMarket={onMarket}
        />
      )}

      {app.state === 'enabled' && <HeadlessSection app={app} apps={apps} busy={busy} act={act} />}

      {app.state === 'enabled' && (manifest.triggers?.length ?? 0) > 0 && (
        <TriggersSection app={app} busy={busy} act={act} />
      )}

      {app.state === 'enabled' && readers.length > 0 && (
        <>
          <SettingsSection>File readers</SettingsSection>
          <SettingsCard>
            {readers.map((r) => (
              <ToggleRow
                key={r.extension}
                id={`reader-${r.extension}`}
                title={`${r.extension} files`}
                sub={`${r.promoted ? 'Read for every app' : 'Read for this app only'}${r.live ? '' : ', not running'}`}
                on={r.promoted}
                {...(!busy && {
                  onFlip: () =>
                    void act(async () => {
                      await (r.promoted
                        ? client.readers.demote(id, r.extension)
                        : client.readers.promote(id, r.extension));
                      settingChanged({ setting: 'file_reader', value: !r.promoted });
                    }),
                })}
              />
            ))}
          </SettingsCard>
        </>
      )}

      {app.state === 'enabled' && manifest.uses?.includes('sessions.create') && (
        <ConversationsSection
          app={app}
          grants={grants}
          agentApps={agentApps}
          busy={busy}
          act={act}
        />
      )}

      {manifest.environment && (
        <>
          <SettingsSection>Environment</SettingsSection>
          <SettingsCard>
            {environment && (
              <>
                <FactRow label="Sandbox" value={apartWords(environment)} />
                <FactRow label="Websites" value={reachWords(environment)} />
                <FactRow
                  label="Folders"
                  value={
                    <span className="hs-fact-lines">
                      {environment.mounts.length === 0 && <span>None</span>}
                      {environment.mounts.map((m) => (
                        <span key={m.handle}>
                          <span className="hs-mono">{shortPath(m.path)}</span>
                          {m.mode === 'read-write' ? ', read and write' : ', read only'}
                        </span>
                      ))}
                    </span>
                  }
                />
              </>
            )}
            <FactRow
              label="Lifetime"
              value={
                manifest.environment.lifetime === 'service'
                  ? 'Keeps running in the background'
                  : 'Runs while a window or a call needs it'
              }
            />
            {environment && <FactRow label="Backend" value={runningWords(environment)} />}
            {environment && <FactRow label="Space used" value={sizeWords(environment.space)} />}
          </SettingsCard>
        </>
      )}

      {(offersTools.length > 0 || offersSkills) && (
        <>
          <SettingsSection>Offered to other apps</SettingsSection>
          <SettingsCard>
            {offersTools.map((name) => {
              const tool = manifest.tools?.find((t) => t.name === name);
              return (
                <ListRow
                  key={name}
                  mark={
                    tool?.icon ? <ChatIcon name={tool.icon} size={14} /> : <HammerGlyph size={14} />
                  }
                  title={tool?.title ?? name}
                  sub={tool?.description}
                />
              );
            })}
            {offersSkills && (
              <ListRow
                mark={<SkillsGlyph size={14} />}
                title="Its skills"
                sub="The agents of other apps may use them"
              />
            )}
          </SettingsCard>
        </>
      )}

      {manifest.agent && (
        <>
          <ArchiveSection app={id} />
          <SettingsSection>Conversations</SettingsSection>
          <SettingsCard>
            <InfoRow
              title="Stored conversations"
              sub="Kept on this computer only."
              value={`${plural(sessions.length, 'conversation')} (${sizeWords(bytes)})`}
            />
            <InfoRow
              title="Memory"
              sub={
                manifest.agent.roots?.includes('memory')
                  ? 'Notes per project, and your user-wide notes when you give them on the Memory page.'
                  : 'This agent keeps no notes between conversations.'
              }
              value={manifest.agent.roots?.includes('memory') ? 'On the Memory page' : 'None'}
            />
            <SettingsActions>
              <Button
                variant="danger"
                icon={<TrashGlyph size={13} />}
                disabled={busy || sessions.length === 0}
                onClick={() => setDoomed('sessions')}
              >
                Delete every conversation of this app
              </Button>
            </SettingsActions>
          </SettingsCard>
        </>
      )}

      <div className="hs-settings-management">
        <Button
          variant="danger"
          icon={app.dev ? <CloseGlyph size={11} /> : <TrashGlyph size={13} />}
          disabled={busy}
          onClick={() => setDoomed('remove')}
        >
          {app.dev ? `Unlink ${manifest.name}` : `Remove ${manifest.name}`}
        </Button>
      </div>
      {doomed === 'sessions' && (
        <ShellConfirm
          title={`Delete every conversation of ${manifest.name}?`}
          body="Every conversation of this app goes, the archived ones too. This cannot be undone."
          action="Delete them"
          onConfirm={() => {
            setDoomed(null);
            void act(() => client.sessions.deleteAll(id));
          }}
          onCancel={() => setDoomed(null)}
        />
      )}
      {doomed === 'remove' && (
        <ShellConfirm
          title={app.dev ? `Unlink ${manifest.name}?` : `Remove ${manifest.name}?`}
          body={
            app.dev
              ? 'The link goes; the folder stays where it is.'
              : 'Its folder and the access you gave it go. Your conversations with it stay. Its own data and the record of what you approved stay under Left behind on the Permissions page, where you can delete them.'
          }
          action={app.dev ? 'Unlink' : `Remove ${manifest.name}`}
          {...(app.dev && { icon: <CloseGlyph size={11} /> })}
          onConfirm={() => {
            setDoomed(null);
            void act(async () => {
              await client.apps.remove(id);
              onRemoved();
            });
          }}
          onCancel={() => setDoomed(null)}
        />
      )}
    </>
  );
}

/** The kinds of model an enabled app runs: its agent's, then each kind
 *  its manifest names. */
function modelKinds(app: AppRecord, models: ModelsAnswer | null): ModelKind[] {
  const own = models?.appEffective[app.id];
  if (!own) return [];
  const agentKind = app.manifest.agent?.model.kind;
  return [
    ...new Set<ModelKind>([
      ...(agentKind ? [agentKind] : []),
      ...(Object.keys(app.manifest.models ?? {}) as ModelKind[]),
    ]),
  ].filter((kind) => own[kind] !== undefined);
}

/** The speech model's rows lead the card, with the languages they follow. */
const speechFirst = (a: ModelKind, b: ModelKind) =>
  Number(b === 'transcription') - Number(a === 'transcription');

/**
 * The model the app runs for each kind it uses, in the picker the
 * window's header shows: the one the person set for the app, which the
 * picker gives back to the default model, or else the one the rule picks.
 * Where none can run, the reason in words, a Download for each model that
 * fits and that this computer's Server has not downloaded, and an Ask for
 * each one a paired Server has not, which installs it once the person
 * there approves.
 */
function ModelSection({
  app,
  models,
  kinds,
  onRead,
}: {
  app: AppRecord;
  models: ModelsAnswer;
  kinds: ModelKind[];
  /** Reads the models again, after a choice or a finished download. */
  onRead: () => void;
}) {
  const subscribe = useContext(PlatformEvents);
  /** The share each running download has, by card id. */
  const [pulling, setPulling] = useState<Record<string, number>>({});
  const pullingRef = useRef(pulling);
  pullingRef.current = pulling;
  const [notice, setNotice] = useState<string | null>(null);
  const { asked, ask: askServer } = usePairedAsks(models, subscribe, setNotice);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type !== 'model.residency') return;
        const share =
          event.state === 'downloading' && event.progress?.totalBytes
            ? event.progress.receivedBytes / event.progress.totalBytes
            : null;
        if (share === null && event.model in pullingRef.current) onRead();
        setPulling((held) => {
          const { [event.model]: _ended, ...rest } = held;
          return share === null ? rest : { ...rest, [event.model]: share };
        });
      }),
    [subscribe, onRead],
  );

  const own = models.appEffective[app.id]!;
  const byId = new Map(models.cards.map((c) => [c.id, c]));
  const thisServer = new Set(
    models.providers.filter((p) => p.kind === 'hearthd' && !p.remote).map((p) => p.id),
  );
  const paired = pairedServers(models.providers);
  const pick = (kind: ModelKind, card: string | null) => {
    setNotice(null);
    void client.models
      .setAppCard(app.id, kind, card)
      .then(() => {
        settingChanged({ setting: 'app_model', value: card ? 'chosen' : 'recommended' });
        onRead();
      })
      .catch((e: unknown) => setNotice(problemWords(e)));
  };
  const download = (card: string) => {
    setNotice(null);
    setPulling((held) => ({ ...held, [card]: 0 }));
    void client.models.pull(card).catch((e: unknown) => {
      setPulling(({ [card]: _failed, ...rest }) => rest);
      setNotice(problemWords(e));
    });
  };
  const ask = (card: string) => {
    setNotice(null);
    void askServer(card).catch((e: unknown) => setNotice(problemWords(e)));
  };

  return (
    <>
      <SettingsSection>
        {kinds.length === 1 && kinds[0] !== 'transcription' ? 'Model' : 'Models'}
      </SettingsSection>
      <SettingsCard>
        {[...kinds].sort(speechFirst).flatMap((kind) => {
          const choice = own[kind];
          const card = choice.card === null ? null : (byId.get(choice.card) ?? null);
          const entry: ModelPickerKind = {
            kind,
            current: card
              ? { card }
              : {
                  card: null,
                  reason: choice.card === null ? choice.reason : 'No provider serves one',
                },
            cards: choice.candidates.flatMap((c) => byId.get(c) ?? []),
          };
          if (kind === 'transcription') {
            return [
              <SpeechRows
                key={kind}
                app={app}
                models={models}
                entry={entry}
                sub={choice.card === null ? choice.reason : undefined}
                downloads={pulling}
                asked={asked}
                onPick={(picked) => pick(kind, picked)}
                onDefault={models.apps[app.id]?.[kind] ? () => pick(kind, null) : undefined}
                onDownload={(picked) =>
                  (paired.has(byId.get(picked)?.provider ?? '') ? ask : download)(picked)
                }
                onRead={onRead}
              />,
            ];
          }
          const downloads =
            choice.card === null
              ? entry.cards.filter(
                  (c) =>
                    (c.state === 'absent' || c.state === 'downloading') &&
                    thisServer.has(c.provider),
                )
              : [];
          const asks =
            choice.card === null
              ? entry.cards.filter((c) => c.state === 'absent' && paired.has(c.provider))
              : [];
          return [
            <InfoRow
              key={kind}
              id={`model-${kind}`}
              title={modelKindWords(kind)}
              {...(choice.card === null && { sub: choice.reason })}
              value={
                <ModelPicker
                  kinds={[entry]}
                  providers={models.providers}
                  onPick={(_kind, picked) => pick(kind, picked)}
                  {...(models.apps[app.id]?.[kind] && { onDefault: () => pick(kind, null) })}
                  onExplore={(task) => window.hearthscale.showServer({ explore: task })}
                />
              }
            />,
            ...downloads.map((c) => (
              <ListRow
                key={`${kind}/${c.id}`}
                mark={
                  c.identity ? (
                    <ModelAvatar identity={c.identity} server={c.provider} size={20} />
                  ) : (
                    <DownloadGlyph size={14} />
                  )
                }
                title={c.label}
                sub="Fits this app, and is not on this computer yet"
                actions={
                  pulling[c.id] === undefined && c.state === 'absent' ? (
                    <Button icon={<DownloadGlyph size={13} />} onClick={() => download(c.id)}>
                      Download
                    </Button>
                  ) : (
                    <StatusWord tone="info" live>
                      Downloading, {percentWords(pulling[c.id] ?? 0)}
                    </StatusWord>
                  )
                }
              />
            )),
            ...asks.map((c) => {
              const server = paired.get(c.provider);
              return (
                <ListRow
                  key={`${kind}/${c.id}`}
                  mark={
                    c.identity ? (
                      <ModelAvatar identity={c.identity} server={c.provider} size={20} />
                    ) : (
                      <DownloadGlyph size={14} />
                    )
                  }
                  title={c.label}
                  actions={
                    asked.includes(c.id) ? (
                      <StatusWord tone="info">Waiting for {server}</StatusWord>
                    ) : (
                      <Button icon={<DownloadGlyph size={13} />} onClick={() => ask(c.id)}>
                        Ask {server}
                      </Button>
                    )
                  }
                />
              );
            }),
          ];
        })}
        {own.transcription && (
          <SpeechHardware
            card={
              own.transcription.card === null ? null : (byId.get(own.transcription.card) ?? null)
            }
          />
        )}
        {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}
      </SettingsCard>
    </>
  );
}

/** The services the app signed in to on its own, each with Sign out,
 *  which forgets the app's tokens there and says so when the service may
 *  still hold the access. */
function SignInSection({
  app,
  busy,
  act,
}: {
  app: AppRecord;
  busy: boolean;
  act: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const id = app.id;
  const [signIns, setSignIns] = useState<AppSignIn[]>([]);
  const [unrevoked, setUnrevoked] = useState<string | null>(null);
  const read = useCallback(() => {
    void client.apps
      .logins(id)
      .then(setSignIns)
      .catch(() => {});
  }, [id]);
  useEffect(read, [read]);
  usePlatformEvent(['authority.appended'], read);

  return (
    <>
      <SettingsSection>Sign-ins</SettingsSection>
      <SettingsCard>
        {signIns.length === 0 && (
          <SettingsNote>{app.manifest.name} is not signed in to any service.</SettingsNote>
        )}
        {signIns.map((signIn) => (
          <ListRow
            key={signIn.issuer}
            mark={<PersonGlyph size={14} />}
            title={serviceOf(signIn.issuer)}
            sub={`Since ${shortDate(signIn.since)}${signIn.scopes.length > 0 ? `, for ${listed(signIn.scopes)}` : ''}`}
            actions={
              <Button
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    setUnrevoked(null);
                    setUnrevoked(await client.apps.logout(id, signIn.issuer));
                  })
                }
              >
                Sign out
              </Button>
            }
          />
        ))}
        {unrevoked && <SettingsNote tone="bad">{unrevoked}</SettingsNote>}
      </SettingsCard>
    </>
  );
}

/** The MCP servers the app's manifest names, each with its state: Sign in
 *  where a remote one waits for a sign-in, and Review where the app waits
 *  to take tools a server added or changed. */
function ServersSection({
  app,
  busy,
  act,
}: {
  app: AppRecord;
  busy: boolean;
  act: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const id = app.id;
  const [servers, setServers] = useState<AppServerInfo[]>([]);
  /** Whether a sign-in runs: it signs in every server that waits for one,
   *  so every Sign in waits for its cards to close. */
  const [signing, setSigning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const read = useCallback(() => {
    void client.apps
      .servers(id)
      .then(setServers)
      .catch(() => {});
  }, [id]);
  useEffect(read, [read]);
  usePlatformEvent(['app.changed', 'authority.appended'], read);
  const signIn = () => {
    setSigning(true);
    setNotice(null);
    void client.apps
      .signInServers(id)
      .catch((e: unknown) => setNotice(problemWords(e)))
      .finally(() => setSigning(false));
  };

  return (
    <>
      <SettingsSection>Servers</SettingsSection>
      <SettingsCard>
        {servers.map((server) => (
          <InfoRow
            key={server.server}
            id={`server-${server.server}`}
            title={<span className="hs-mono">{server.server}</span>}
            {...(server.error && { help: server.error })}
            value={
              <span className="hs-key-control">
                <ServerStateWord state={server.state} />
                {server.state === 'needs_auth' && (
                  <Button disabled={busy || signing} onClick={signIn}>
                    Sign in
                  </Button>
                )}
                {server.pending.length > 0 && (
                  <Button
                    disabled={busy}
                    onClick={() => void act(() => client.apps.reviewServers(id))}
                  >
                    Review new tools
                  </Button>
                )}
              </span>
            }
          />
        ))}
        {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}
      </SettingsCard>
    </>
  );
}

/** The rooms the app is in, each with the others in it, and the press
 *  that takes the app out: a room this computer opened ends for everyone
 *  in it. A room this computer joined and is with no one in is out of
 *  reach, and the platform joins it again. */
function RoomsSection({
  app,
  busy,
  act,
}: {
  app: AppRecord;
  busy: boolean;
  act: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const id = app.id;
  const [rooms, setRooms] = useState<Room[]>([]);
  const read = useCallback(() => {
    void client.peers
      .rooms(id)
      .then(setRooms)
      .catch(() => {});
  }, [id]);
  useEffect(read, [read]);
  usePlatformEvent(['peers.changed', 'peers.ended'], read);

  return (
    <>
      <SettingsSection>Rooms</SettingsSection>
      <SettingsCard>
        {rooms.length === 0 && <SettingsNote>{app.manifest.name} is in no room.</SettingsNote>}
        {rooms.map((room) => (
          <ListRow
            key={room.id}
            mark={<LaptopGlyph size={14} />}
            title={
              room.peers.length > 0
                ? `With ${plural(room.peers.length, 'other computer')}`
                : room.opener === room.me
                  ? 'No one else yet'
                  : 'Joining again'
            }
            actions={
              <Button
                disabled={busy}
                onClick={() => void act(() => client.peers.leave(id, room.id))}
              >
                {room.opener === room.me ? 'End room' : 'Leave'}
              </Button>
            }
          />
        ))}
      </SettingsCard>
    </>
  );
}

/** The words a trigger's row names it by, for a kind with no row of its
 *  own. */
const TRIGGER_TITLES: Record<
  Exclude<TriggerDeclaration['kind'], 'hotkey' | 'tray' | 'inbound' | 'event'>,
  string
> = {
  time: 'Alarms',
  folder: 'Folder changes',
  'device-in-use': 'Device use',
  program: 'Programs',
  device: 'Devices',
  system: 'Computer events',
};

/** The app's triggers: each hotkey with the keys in force, which the
 *  person records anew or resets, and whether it is registered and why
 *  not; each tray item; each inbound trigger's address, whose secret is
 *  the whole of what a program needs to start the app; each event of
 *  another app it hears, active while that app is switched on; and every
 *  other trigger with whether it is active and why not. */
function TriggersSection({
  app,
  busy,
  act,
}: {
  app: AppRecord;
  busy: boolean;
  act: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const { platform, triggers } = useShell();
  const url = platform.daemon?.kind === 'running' ? platform.daemon.url : '';
  const nameOf = (id: string) => platform.apps.find((a) => a.id === id)?.manifest.name ?? id;
  const states = triggers.states.filter((state) => state.app === app.id);
  const setKeys = (name: string, keys: string | null) =>
    void act(() => client.triggers.setKeys(app.id, name, keys));
  return (
    <>
      <SettingsSection>Triggers</SettingsSection>
      <SettingsCard>
        {states.map(({ trigger, takenBy, path, keys }) => {
          const missing = triggers.unregistered[`${app.id}/${trigger.name}`];
          const notActive = <StatusWord tone="warn">Not active</StatusWord>;
          if (trigger.kind === 'hotkey') {
            const reason = takenBy
              ? `${nameOf(takenBy)} holds these keys.`
              : keys
                ? missing
                : 'Set keys to use this hotkey.';
            return (
              <InfoRow
                key={trigger.name}
                title={`Keys for ${trigger.name}`}
                {...(reason && { help: reason })}
                value={
                  <KeyRecorder
                    keys={keys ? keysShown(keys) : null}
                    read={acceleratorOf}
                    readPointer={mouseButtonOf}
                    together={keysTogether}
                    onRecord={(recorded) => setKeys(trigger.name, recorded)}
                    onStart={() => void window.hearthscale.triggers.suspend(true)}
                    onEnd={() => void window.hearthscale.triggers.suspend(false)}
                    {...(keys !== trigger.keys && { onReset: () => setKeys(trigger.name, null) })}
                    {...(reason && { status: notActive })}
                    disabled={busy}
                  />
                }
              />
            );
          }
          if (trigger.kind === 'tray') {
            return <InfoRow key={trigger.name} title={trigger.title} value="In the tray" />;
          }
          if (trigger.kind === 'event') {
            const from = platform.apps.find((a) => a.id === trigger.app);
            const hears = from?.state === 'enabled' && from.available;
            return (
              <InfoRow
                key={trigger.name}
                title={`Event "${trigger.event}" of ${nameOf(trigger.app)}`}
                {...(!hears && {
                  help: `${nameOf(trigger.app)} is not installed and switched on, so its event does not come.`,
                })}
                value={hears ? 'Active' : notActive}
              />
            );
          }
          if (trigger.kind === 'inbound') {
            return (
              <InfoRow
                key={trigger.name}
                title={`Inbound address for ${trigger.name}`}
                help="Anyone who can reach this computer's platform with this address can start the app. Keep it private."
                value={<span className="hs-mono">{`${url}${path ?? ''}`}</span>}
              />
            );
          }
          return (
            <InfoRow
              key={trigger.name}
              title={`${TRIGGER_TITLES[trigger.kind]} for ${trigger.name}`}
              {...(missing && { help: missing })}
              value={missing ? notActive : 'Active'}
            />
          );
        })}
      </SettingsCard>
    </>
  );
}

/** What a headless app offers another app, in words. */
function offerWords(manifest: AppRecord['manifest']): string {
  const tools = manifest.capabilities?.tools?.length ?? 0;
  return tools > 0 ? plural(tools, 'tool', 'tools') : '';
}

/** Whether a package is a headless app, which serves the apps it is
 *  attached to. */
const headless = (manifest: AppRecord['manifest']) => manifestKind(manifest) === 'headless';

/**
 * The attachments of headless apps to apps with an agent: on an app's
 * page, a switch per enabled headless app that offers tools; on a
 * headless app's page, a switch per enabled app with an agent. One switch
 * gives the app's agent the headless app's tools.
 */
function HeadlessSection({
  app,
  apps,
  busy,
  act,
}: {
  app: AppRecord;
  apps: AppRecord[];
  busy: boolean;
  act: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const headlessPage = headless(app.manifest);
  if (!headlessPage && !app.manifest.agent) return null;
  const rows = apps
    .filter((other) => other.id !== app.id && other.state === 'enabled')
    .filter((other) =>
      headlessPage
        ? other.manifest.agent !== undefined
        : headless(other.manifest) && offerWords(other.manifest) !== '',
    )
    .map((other) => {
      const [offerer, target] = headlessPage ? [app, other] : [other, app];
      return { other, offerer, target, on: offerer.attachedTo.includes(target.id) };
    });
  if (rows.length === 0 || (headlessPage && offerWords(app.manifest) === '')) return null;
  return (
    <>
      <SettingsSection>{headlessPage ? 'Attached to' : 'Headless apps'}</SettingsSection>
      <SettingsCard>
        {rows.map(({ other, offerer, target, on }) => (
          <ListRow
            key={other.id}
            id={`headless-${other.id}`}
            mark={<AppMark app={other} size={16} />}
            title={other.manifest.name}
            sub={
              headlessPage
                ? on
                  ? 'Attached'
                  : 'Not attached'
                : `${offerWords(offerer.manifest)}${on ? '' : `, not attached to ${target.manifest.name}`}`
            }
            actions={
              <Toggle
                checked={on}
                disabled={busy}
                aria-label={`${target.manifest.name} uses ${offerer.manifest.name}`}
                onChange={(next) =>
                  void act(async () => {
                    await client.apps.attach(offerer.id, target.id, next);
                    settingChanged({ setting: 'headless_attached', value: next });
                  })
                }
              />
            }
          />
        ))}
      </SettingsCard>
    </>
  );
}

/** A connector the manifest recommends and the app has not attached: the
 *  one on this computer, or null for one only the Marketplace lists. */
interface Hint {
  other: string;
  installed: ConnectorInfo | null;
  name: string;
}

/**
 * The connectors attached to the app, each with Detach and the switch
 * that gives the app its tools or holds them back while the attachment
 * stays; a press that attaches another; and the connectors the manifest
 * recommends that are not attached: Attach for one on this computer, the
 * Marketplace for one it lists. Shown for an app whose agent or backend
 * can use connectors, or that holds or is recommended one.
 */
function ConnectorSection({
  app,
  connectors,
  listing,
  busy,
  act,
  onMarket,
}: {
  app: AppRecord;
  connectors: ConnectorInfo[];
  listing: MarketListing | null;
  busy: boolean;
  act: (work: () => Promise<unknown>) => Promise<void>;
  onMarket: (id: string) => void;
}) {
  const id = app.id;
  const bindingOf = (c: ConnectorInfo) => c.bindings.find((b) => b.app === id);
  const attached = connectors.filter((c) => bindingOf(c) !== undefined);
  const available = connectors.filter((c) => bindingOf(c) === undefined);
  const hints = (app.manifest.recommends ?? []).flatMap((other): Hint[] => {
    if (attached.some((c) => c.config.id === other)) return [];
    const installed = connectors.find((c) => c.config.id === other);
    if (installed) return [{ other, installed, name: installed.config.name }];
    const entry = listing?.entries.find((e) => e.id === other && e.kind === 'connector');
    return entry ? [{ other, installed: null, name: entry.name }] : [];
  });
  const uses = app.manifest.agent !== undefined || (app.manifest.uses ?? []).includes('catalogue');
  if (!uses && attached.length === 0 && hints.length === 0) return null;
  const tools = (c: ConnectorInfo) =>
    plural(c.tools.filter((t) => t.pinned).length, 'tool', 'tools');
  /** Attaches a connector to the app or detaches it, and records it. */
  const attach = async (connector: string, on: boolean) => {
    await (on ? client.connectors.attach(connector, id) : client.connectors.detach(connector, id));
    settingChanged({ setting: 'connector_attached', value: on });
  };

  return (
    <>
      <SettingsSection
        action={
          available.length > 0 ? (
            <SettingsSelect
              value=""
              placeholder="Attach a connector"
              disabled={busy}
              options={available.map((c) => ({
                value: c.config.id,
                label: c.config.name,
                sub: tools(c),
              }))}
              onPick={(connector) => void act(() => attach(connector, true))}
              minWidth={220}
            />
          ) : undefined
        }
      >
        Connectors
      </SettingsSection>
      <SettingsCard>
        {attached.length === 0 && hints.length === 0 && (
          <SettingsNote>No connector is attached.</SettingsNote>
        )}
        {attached.map((c) => {
          const off = bindingOf(c)?.disabled === true;
          const loaded = bindingOf(c)?.loaded === true;
          return (
            <Fragment key={c.config.id}>
              <ListRow
                id={`connector-${c.config.id}`}
                mark={<ConnectorMark connector={c} size={16} />}
                title={c.config.name}
                sub={off ? `${tools(c)}, switched off for ${app.manifest.name}` : tools(c)}
                actions={
                  <>
                    <Button
                      variant="ghost"
                      icon={<CloseGlyph size={11} />}
                      disabled={busy}
                      onClick={() => void act(() => attach(c.config.id, false))}
                    >
                      Detach
                    </Button>
                    <Toggle
                      checked={!off}
                      disabled={busy}
                      aria-label={`${app.manifest.name} uses ${c.config.name}`}
                      onChange={(on) =>
                        void act(async () => {
                          await client.connectors.setDisabled(c.config.id, id, !on);
                          settingChanged({ setting: 'connector_attached', value: on });
                        })
                      }
                    />
                  </>
                }
              />
              {!off && app.manifest.agent && (
                <ToggleRow
                  id={`connector-${c.config.id}-loaded`}
                  title={`Always load ${c.config.name}`}
                  help={`Its tools are in every request of ${app.manifest.name}'s agent, not only found through the tool search, and take room in the model's context.`}
                  on={loaded}
                  onFlip={() =>
                    void act(() => client.connectors.setLoaded(c.config.id, id, !loaded))
                  }
                />
              )}
            </Fragment>
          );
        })}
        {hints.map((hint) => (
          <ListRow
            key={hint.other}
            id={`connector-${hint.other}`}
            mark={
              hint.installed ? (
                <ConnectorMark connector={hint.installed} size={16} />
              ) : (
                <AppIcon src={null} role="connector" size={16} />
              )
            }
            title={hint.name}
            sub={
              hint.installed
                ? `Recommended by ${app.manifest.name}`
                : `Recommended by ${app.manifest.name}. The Marketplace installs it.`
            }
            actions={
              hint.installed ? (
                <Button disabled={busy} onClick={() => void act(() => attach(hint.other, true))}>
                  Attach
                </Button>
              ) : (
                <Button icon={<MarketGlyph size={13} />} onClick={() => onMarket(hint.other)}>
                  Open in the Marketplace
                </Button>
              )
            }
          />
        ))}
      </SettingsCard>
    </>
  );
}

/**
 * Where the app may start conversations: every app with an agent, now and
 * later, or the apps switched on one by one. Turning one app off while
 * every app is allowed replaces the one grant by a grant per other app.
 */
function ConversationsSection({
  app,
  grants,
  agentApps,
  busy,
  act,
}: {
  app: AppRecord;
  grants: Grant[];
  agentApps: AppRecord[];
  busy: boolean;
  act: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const id = app.id;
  const name = app.manifest.name;
  const rights = grants.filter((g) => g.right === 'sessions.create');
  const every = rights.some((g) => g.subject === '*');
  const named = rights.map((g) => g.subject.replace(/^app:/, ''));
  const grant = (target: AppRecord) =>
    client.grants.add({
      principal: { kind: 'app', id },
      right: 'sessions.create',
      subject: `app:${target.id}`,
      label: `${name} may start conversations in ${target.manifest.name}`,
    });
  const setEvery = (on: boolean) =>
    act(async () => {
      for (const g of rights) await client.grants.revoke(g);
      if (on) {
        await client.grants.add({
          principal: { kind: 'app', id },
          right: 'sessions.create',
          subject: '*',
          label: `${name} may start conversations in your other apps`,
        });
      }
    });
  const setOne = (target: AppRecord, on: boolean) =>
    act(async () => {
      if (every) {
        for (const g of rights) await client.grants.revoke(g);
        for (const other of agentApps) if (other.id !== target.id) await grant(other);
        return;
      }
      const held = rights.find((g) => g.subject === `app:${target.id}`);
      if (held && !on) await client.grants.revoke(held);
      if (!held && on) await grant(target);
    });

  return (
    <>
      <SettingsSection>Conversations in other apps</SettingsSection>
      <SettingsCard>
        <ToggleRow
          id="sessions-every"
          title="Every app with an agent, now or later"
          sub="Off, only the apps switched on below."
          on={every}
          {...(!busy && { onFlip: () => void setEvery(!every) })}
        />
        {agentApps.map((target) => {
          const allowed = every || named.includes(target.id);
          return (
            <ToggleRow
              key={target.id}
              id={`sessions-${target.id}`}
              title={target.manifest.name}
              on={allowed}
              {...(!busy && { onFlip: () => void setOne(target, !allowed) })}
            />
          );
        })}
      </SettingsCard>
    </>
  );
}
