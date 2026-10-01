/**
 * The inner window: the page layer, the daemon's notice, the requests
 * that float, a view over the window, and the mode on screen or the app's
 * toolbar over the workspace's tiles.
 */
import {
  BrowserPages,
  Button,
  Card,
  ModelPicker,
  RestartGlyph,
  Tip,
  ViewSheet,
} from '@hearthscale/ui';
import { AppMark } from './AppMark.tsx';
import { useShell } from './context.ts';
import { DocsView } from './docs/DocsView.tsx';
import { MarketView } from './market/MarketView.tsx';
import { SettingsView } from './settings/SettingsView.tsx';
import { WorkspaceView } from './workspace/WorkspaceView.tsx';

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
  return (
    <div className="hs-window-wrap">
      <div className="hs-window">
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

/** The app's toolbar over the workspace's tiles. */
function AppView() {
  const { platform, sessions, keys, composer } = useShell();
  const { models, serverStarting } = platform;
  const { selApp, selAppId, session, appName, showChat, newSession } = sessions;
  const { sidebarToggle } = keys;
  const { pickerKinds, pickModel } = composer;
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
      </div>

      <div className="hs-crow">
        <WorkspaceView />
      </div>
    </>
  );
}
