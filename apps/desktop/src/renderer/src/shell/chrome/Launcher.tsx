/**
 * The page a new tab opens on: an address field that opens what it names
 * in a browser page, and the tools the tab can become, one line each. The
 * tools are the ones the app of the conversation on screen offers; More
 * tools unfolds the rest of them. With no app installed the page says so
 * and points at the Marketplace.
 */
import { useState } from 'react';
import {
  addressOf,
  BranchGlyph,
  Button,
  DotsGlyph,
  FolderGlyph,
  GlobeGlyph,
  LauncherRow,
  MarketGlyph,
  SettingsSearch,
  TerminalGlyph,
  UiIcon,
  type AppPanel,
  type CorePanel,
  type PanelTab,
} from '@hearthscale/ui';
import { PanelMark } from '../AppMark.tsx';
import { useShell } from '../context.ts';

export function Launcher({ tab }: { tab: string }) {
  const { platform, workspace, sessions, panels, keys, pages } = useShell();
  const [address, setAddress] = useState('');
  const [more, setMore] = useState(false);
  const app = sessions.selAppId;

  if (sessions.shellApps.length === 0) {
    return (
      <div className="hs-empty-view">
        <UiIcon name="app" size={30} />
        <span className="hs-empty-view-title">No apps yet</span>
        <span>Install your first app from the Marketplace.</span>
        <Button size="sm" icon={<MarketGlyph size={14} />} onClick={() => pages.openMarket()}>
          Marketplace
        </Button>
      </div>
    );
  }
  if (!app) return null;

  const open = (panel: Omit<PanelTab, 'id'>) => workspace.fill(tab, { kind: 'panel', app, panel });
  /** A one-instance panel open in any tile comes forward in place of
   *  this tab. */
  const openApp = (panel: AppPanel) => {
    const shown =
      panel.instances === 'one'
        ? panels.findPanelTab(
            (p) => p.kind === 'app' && p.app?.app === panel.app && p.app.panel === panel.id,
          )
        : null;
    if (shown) {
      workspace.closeTab(tab);
      workspace.activate(shown);
    } else open({ kind: 'app', title: panel.title, app: { app: panel.app, panel: panel.id } });
  };
  const offers = (kind: CorePanel) => panels.corePanels.includes(kind);
  const panelRow = (panel: AppPanel) => {
    const owner = platform.apps.find((a) => a.id === panel.app);
    return (
      <LauncherRow
        key={`${panel.app}/${panel.id}`}
        icon={owner && <PanelMark app={owner} panel={panel.id} size={16} />}
        label={panel.title}
        onClick={() => openApp(panel)}
      />
    );
  };
  const own = panels.appPanels.filter((p) => !p.plugin);
  const others = panels.appPanels.filter((p) => p.plugin);
  const hasMore = offers('diff') || panels.appPanels.length > 0;

  return (
    <div className="hs-panel-start">
      {offers('browser') && (
        <form
          className="hs-launcher-address"
          onSubmit={(e) => {
            e.preventDefault();
            const typed = address.trim();
            if (typed) open({ kind: 'browser', title: 'New tab', url: addressOf(typed) });
          }}
        >
          <SettingsSearch
            value={address}
            placeholder="Search or enter an address"
            onChange={setAddress}
          />
        </form>
      )}
      {offers('files') && (
        <LauncherRow
          icon={<FolderGlyph className="hs-panel-muted-icon" size={16} />}
          label="Files"
          keys={keys.keyChip('files.open')}
          onClick={() => open({ kind: 'files', title: 'Files' })}
        />
      )}
      {offers('terminal') && (
        <LauncherRow
          icon={<TerminalGlyph className="hs-panel-muted-icon" size={16} />}
          label="Terminal"
          keys={keys.keyChip('terminal.open')}
          onClick={() => open({ kind: 'terminal', title: 'Terminal' })}
        />
      )}
      {offers('browser') && (
        <LauncherRow
          icon={<GlobeGlyph className="hs-panel-muted-icon" size={16} />}
          label="New page"
          keys={keys.keyChip('tab.new')}
          onClick={() => open({ kind: 'browser', title: 'New tab' })}
        />
      )}
      {hasMore && (
        <LauncherRow
          icon={<DotsGlyph className="hs-panel-muted-icon" size={16} />}
          label="More tools"
          onClick={() => setMore((m) => !m)}
        />
      )}
      {more && (
        <>
          {offers('diff') && (
            <LauncherRow
              icon={<BranchGlyph className="hs-panel-muted-icon" size={16} />}
              label="Diff"
              onClick={() => open({ kind: 'diff', title: 'Diff' })}
            />
          )}
          {own.map(panelRow)}
          {others.length > 0 && <span className="hs-panel-start-heading">From other apps</span>}
          {others.map(panelRow)}
        </>
      )}
    </div>
  );
}
