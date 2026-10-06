/**
 * The page a new tab opens on: an address field that opens what it names
 * in the person's browser, in place of this tab, or in the system's
 * browser while that is theirs, and the tools the tab can become, one line
 * each: the shell's own, a new page of the person's browser, then More
 * tools, which unfolds Diff and the surfaces apps place in a tab, those of
 * the app on screen first. With no app on the rail the page says so and
 * points at the Marketplace.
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
  type PanelTab,
} from '@hearthscale/ui';
import { PanelMark } from '../AppMark.tsx';
import { useShell } from '../context.ts';
import { keepPageAddress } from '../web.tsx';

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
  /** A surface open in any tile comes forward in place of this tab. */
  const openApp = (panel: AppPanel) => {
    const shown = panels.findPanelTab(
      (p) => p.kind === 'app' && p.app?.app === panel.app && p.app.panel === panel.id,
    );
    if (shown) {
      workspace.closeTab(tab);
      workspace.activate(shown);
    } else open({ kind: 'app', title: panel.title, app: { app: panel.app, panel: panel.id } });
  };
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
  const own = panels.appPanels.filter((p) => !p.other);
  const others = panels.appPanels.filter((p) => p.other);

  return (
    <div className="hs-panel-start">
      <form
        className="hs-launcher-address"
        onSubmit={(e) => {
          e.preventDefault();
          const typed = address.trim();
          if (!typed) return;
          const url = addressOf(typed);
          const page = panels.browserTab();
          if (page) {
            keepPageAddress(tab, url);
            workspace.fill(tab, page);
          } else void window.hearthscale.openExternal(url);
        }}
      >
        <SettingsSearch
          value={address}
          placeholder="Search or enter an address"
          onChange={setAddress}
        />
      </form>
      <LauncherRow
        icon={<FolderGlyph className="hs-panel-muted-icon" size={16} />}
        label="Files"
        keys={keys.keyChip('files.open')}
        onClick={() => open({ kind: 'files', title: 'Files' })}
      />
      <LauncherRow
        icon={<TerminalGlyph className="hs-panel-muted-icon" size={16} />}
        label="Terminal"
        keys={keys.keyChip('terminal.open')}
        onClick={() => open({ kind: 'terminal', title: 'Terminal' })}
      />
      {panels.browser && (
        <LauncherRow
          icon={<GlobeGlyph className="hs-panel-muted-icon" size={16} />}
          label="New page"
          keys={keys.keyChip('tab.new')}
          onClick={() => {
            const page = panels.browserTab();
            if (page) workspace.fill(tab, page);
          }}
        />
      )}
      <LauncherRow
        icon={<DotsGlyph className="hs-panel-muted-icon" size={16} />}
        label="More tools"
        onClick={() => setMore((m) => !m)}
      />
      {more && (
        <>
          <LauncherRow
            icon={<BranchGlyph className="hs-panel-muted-icon" size={16} />}
            label="Diff"
            onClick={() => open({ kind: 'diff', title: 'Diff' })}
          />
          {own.map(panelRow)}
          {others.length > 0 && <span className="hs-panel-start-heading">From other apps</span>}
          {others.map(panelRow)}
        </>
      )}
    </div>
  );
}
