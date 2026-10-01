/**
 * The inner window: the page layer, the daemon's notice, the requests
 * that float, a view over the window, and the mode on screen in its
 * window under the top lane row, or the workspace.
 */
import {
  BrowserPages,
  Button,
  Card,
  Chat,
  ModelPicker,
  Panel,
  PanelClosedGlyph,
  PanelOpenGlyph,
  PermissionLevelControl,
  RestartGlyph,
  survives,
  Tip,
  UiIcon,
  ViewSheet,
} from '@hearthscale/ui';
import { AppMark } from './AppMark.tsx';
import { useShell } from './context.ts';
import { DocsView } from './docs/DocsView.tsx';
import { EnableCard } from './EnableCard.tsx';
import { MarketView } from './market/MarketView.tsx';
import { dropFrom } from './platform.ts';
import { RealmSlot } from './RealmSlot.tsx';
import { realmKey } from './realms.ts';
import { chatRecords } from './records.ts';
import { SettingsView } from './settings/SettingsView.tsx';

export function InnerWindow() {
  const shell = useShell();
  const { apps, daemon, restarting, setRestarting, refreshApps } = shell.platform;
  const {
    docs,
    setDocs,
    market,
    setMarket,
    settings,
    manifest,
    readManifest,
    askIn,
    closeDocs,
    closeMarket,
    closeSettings,
    openDocs,
    openMarket,
    openSettings,
    settingsHits,
    settingsIndex,
    setSettingsPage,
    setSettingsQuery,
  } = shell.modes;
  const { pageHost, browserPages, patchPage, sheetView, views, closeSheet } = shell.panels;
  const { floatingAsks, askPanel } = shell.asks;
  const { sidebarToggle } = shell.keys;
  const { openPrompt } = shell.commands;
  const { setWalk } = shell.walk;
  const mode = docs !== null || market !== null || settings !== null;
  return (
    <div className="hs-window-wrap" data-mode={mode ? 'true' : 'false'}>
      {mode && <div className="hs-mode-lane" />}
      <div className={mode ? 'hs-window' : 'hs-window-tiles'}>
        <BrowserPages host={pageHost} pages={browserPages} onPatch={patchPage} />
        {daemon?.kind === 'stopped' && (
          <div className="hs-window-notice" role="alert">
            <Card variant="gate">
              <span className="hs-window-notice-text">{daemon.reason}</span>
              <Button
                variant="primary"
                icon={<RestartGlyph size={14} />}
                disabled={restarting}
                onClick={() => {
                  setRestarting(true);
                  void window.hearthscale.platform
                    .restartDaemon()
                    .finally(() => setRestarting(false));
                }}
              >
                {restarting ? 'Restarting…' : 'Restart'}
              </Button>
            </Card>
          </div>
        )}
        {floatingAsks.length > 0 && (
          <div className="hs-ask-float">{askPanel(floatingAsks, 'floating')}</div>
        )}
        {sheetView && (
          <ViewSheet
            target={sheetView.target}
            source={views}
            title={sheetView.title}
            onClose={closeSheet}
          />
        )}
        {docs ? (
          <DocsView
            manifest={manifest}
            onRetry={readManifest}
            slug={docs.slug}
            hash={docs.hash}
            sidebarToggle={sidebarToggle}
            onPage={(slug, hash) => setDocs({ slug, hash })}
            onExternal={(url) => void window.hearthscale.openExternal(url)}
            askIn={askIn}
            onAsk={(app, text) => openPrompt.current(text, app)}
            onClose={closeDocs}
          />
        ) : market ? (
          <MarketView
            apps={apps}
            openId={market.id}
            onOpen={(id) => setMarket({ id })}
            sidebarToggle={sidebarToggle}
            onExternal={(url) => void window.hearthscale.openExternal(url)}
            onSettings={(page) => openSettings(page)}
            onClose={closeMarket}
          />
        ) : settings ? (
          <SettingsView
            page={settings.page}
            query={settings.query}
            apps={apps}
            onAppsChanged={() => void refreshApps()}
            onMarket={(id) => openMarket(id)}
            hits={settingsHits}
            names={settingsIndex.names}
            sidebarToggle={sidebarToggle}
            onPage={setSettingsPage}
            onQuery={setSettingsQuery}
            onClose={closeSettings}
            onDocs={openDocs}
            onIntroduction={(app) => {
              closeSettings();
              setWalk({ app });
            }}
          />
        ) : (
          <AppView />
        )}
      </div>
    </div>
  );
}

/** The app's toolbar, its view or its enable card, its kept pages and its
 *  right panel. */
function AppView() {
  const { platform, frame, sessions, memory, keys, composer, realms, panels, chat, asks, menus } =
    useShell();
  const { apps, models, levels, daemon, daemonUrl, serverStarting, refreshApps } = platform;
  const { setRdrag } = frame;
  const {
    selApp,
    selAppId,
    selSession,
    session,
    appName,
    showChat,
    showOwn,
    showEnable,
    pendingProject,
    pendingName,
    forkedFrom,
    newSession,
    openSession,
    realmSession,
  } = sessions;
  const {
    mem,
    setDraft,
    patchShelf,
    addToShelf,
    attachFromPanel,
    ensureSession,
    panelState,
    patchPanel,
  } = memory;
  const { keyChip, sidebarToggle } = keys;
  const { setAppLevel, shownRefused, waiting, pickerKinds, pickModel } = composer;
  const { realmHost, keptRealms, ownApps } = realms;
  const { guestAppearance, chatLive, openViewStable, panelSource, hasPanel, togglePanel } = panels;
  const { source, greeting } = chat;
  const { setAnchored, dockedAsks, anchoredAsks, askPanel, wordsFor, chatWords, chatDock } = asks;
  const { openMenu } = menus;
  return (
    <>
      <div className="hs-toolbar">
        {sidebarToggle}

        {selApp && (
          <span
            className={[showChat ? 'hs-tipwrap hs-hovbox' : undefined, 'hs-app-picker']
              .filter(Boolean)
              .join(' ')}
            onClick={showChat ? () => newSession(selApp.id) : undefined}
            style={{ cursor: showChat ? 'pointer' : undefined }}
          >
            <span className="hs-toolbar-mark">
              <AppMark app={selApp} size={18} />
            </span>
            <span className="hs-toolbar-label">{appName}</span>
            {showChat && <Tip style={{ top: 34, left: 0 }} title="New session" />}
          </span>
        )}
        {selAppId && session && (
          <>
            <span className="hs-breadcrumb-separator">/</span>
            <span className="hs-session-title">{session.title}</span>
          </>
        )}

        <span className="hs-flex-spacer" />
        {pickerKinds.length > 0 && models && (
          <ModelPicker
            kinds={pickerKinds}
            providers={models.providers}
            {...(serverStarting && { waiting: 'Starting the Server…' })}
            onPick={pickModel}
          />
        )}
        {hasPanel && (
          <span className="hs-tipwrap hs-hovmut hs-toolbar-button" onClick={togglePanel}>
            {panelState.open ? <PanelOpenGlyph size={16} /> : <PanelClosedGlyph size={16} />}
            <Tip
              style={{ top: 34, right: 0 }}
              title="Toggle panel"
              chip={keyChip('panel.toggle')}
            />
          </span>
        )}
      </div>

      <div className="hs-crow">
        <div className="hs-main-view">
          {showChat ? (
            <Chat
              sessionId={selSession}
              source={source}
              ensureSession={ensureSession}
              app={selAppId!}
              {...(!selSession &&
                pendingProject && {
                  project: pendingProject,
                  ...(pendingName && { destination: pendingName }),
                })}
              draft={mem.draft ?? null}
              onDraftChange={setDraft}
              shelf={mem.shelf ?? []}
              onShelfChange={(items) => patchShelf(() => items)}
              dock={chatDock}
              answering={dockedAsks.length > 0}
              {...(chatWords && { answerText: chatWords })}
              greeting={greeting}
              {...(waiting && { waiting })}
              stopped={daemon?.kind === 'stopped'}
              {...(forkedFrom && { forkedFrom })}
              onOpenSession={openSession}
              records={chatRecords}
              {...(selApp?.manifest.agent &&
                levels && {
                  composerLeading: (
                    <PermissionLevelControl
                      scope="app"
                      plain
                      dir="up"
                      appName={selApp.manifest.name}
                      level={levels.apps[selApp.id] ?? null}
                      inForce={levels.apps[selApp.id] ?? levels.global}
                      {...(levels.autoUnavailable && {
                        autoUnavailable: levels.autoUnavailable,
                      })}
                      onChange={(next) => setAppLevel(selApp.id, next)}
                    />
                  ),
                  ...(shownRefused?.app === selApp.id && {
                    levelRefused: shownRefused.words,
                  }),
                })}
            />
          ) : showEnable && selApp ? (
            <EnableCard
              key={selApp.id}
              app={selApp}
              apps={apps}
              onEnabled={() => void refreshApps()}
            />
          ) : (
            !showOwn && (
              <div className="hs-empty-view">
                <UiIcon name="app" size={30} />
                <span className="hs-empty-view-title">No apps yet</span>
              </div>
            )
          )}
          {daemonUrl &&
            keptRealms
              .filter((id) => ownApps.has(id))
              .map((id) => {
                const onScreen = showOwn && selAppId === id;
                return (
                  <RealmSlot
                    key={realmKey(daemonUrl, id, apps)}
                    url={daemonUrl}
                    app={id}
                    slot={{ kind: 'main', ...(onScreen && { session: selSession }) }}
                    shown={onScreen}
                    appearance={guestAppearance}
                    onSession={(session) => realmSession(id, session)}
                    onOpenView={openViewStable}
                    onOpenLink={(url) => chatLive.current.openLink(url)}
                    {...realmHost(id)}
                    dock={
                      onScreen && anchoredAsks.length > 0
                        ? (movedAt) => askPanel(anchoredAsks, 'docked', movedAt)
                        : null
                    }
                    answerText={onScreen ? wordsFor(anchoredAsks) : undefined}
                    onAnchor={(placed) =>
                      setAnchored((held) =>
                        placed === held.has(id)
                          ? held
                          : placed
                            ? new Set(held).add(id)
                            : dropFrom(held, id),
                      )
                    }
                  />
                );
              })}
        </div>
        {hasPanel && (
          <Panel
            state={panelState}
            onChange={patchPanel}
            onResizing={setRdrag}
            source={panelSource}
            onAttach={attachFromPanel}
            onFileMenu={(path, e) => openMenu('file', path, e)}
            onQuote={(shell, text) =>
              addToShelf([{ kind: 'selection', id: crypto.randomUUID(), shell, text }])
            }
            onComment={(comment) => addToShelf([{ kind: 'comment', comment }])}
            onPatchRead={(diff, patch) =>
              patchShelf((items) => {
                const kept = items.filter(
                  (i) => i.kind !== 'comment' || survives(patch, diff, i.comment),
                );
                return kept.length === items.length ? items : kept;
              })
            }
          />
        )}
      </div>
    </>
  );
}
