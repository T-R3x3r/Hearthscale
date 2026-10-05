/**
 * The inner window: the page layer, the daemon's notice, the requests
 * that float, a view over the window, and the mode on screen in its
 * window under the top lane row, or the workspace.
 */
import { BrowserPages, Button, Card, RestartGlyph, ViewSheet } from '@hearthscale/ui';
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
          <WorkspaceView />
        )}
      </div>
    </div>
  );
}
