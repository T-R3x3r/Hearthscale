/**
 * The side column: the rail, and beside it the documentation's or
 * Settings' navigation while one of them is open.
 */
import { Mark, Rail } from '@hearthscale/ui';
import { useShell } from './context.ts';
import { DocsNav } from './docs/DocsNav.tsx';
import { useLadder } from './rail/ladder.tsx';
import { SettingsNav } from './settings/SettingsNav.tsx';

export function Side() {
  const shell = useShell();
  const { apps } = shell.platform;
  const { collapsed, setSdrag } = shell.frame;
  const {
    docs,
    setDocs,
    settings,
    manifest,
    docsQuery,
    setDocsQuery,
    closeDocs,
    settingsPages,
    setSettingsPage,
    setSettingsQuery,
    closeSettings,
    openMarket,
    inMode,
  } = shell.modes;
  const { shellApps, setAppOrder, selAppId, openApp } = shell.sessions;
  const ladder = useLadder();
  return (
    <div className="hs-side">
      <Rail
        top={<Mark />}
        apps={shellApps.map((a) => ({ id: a.id, name: a.name, mark: a.logo }))}
        active={inMode ? selAppId : null}
        onOpen={openApp}
        onReorder={setAppOrder}
        onDragging={setSdrag}
        ladder={ladder.rungs}
        notice={ladder.notice}
        onMarketplace={() => openMarket()}
      />
      {ladder.sheet}
      {docs ? (
        <div className="hs-side-nav">
          <DocsNav
            collapsed={collapsed}
            manifest={typeof manifest === 'object' ? manifest : null}
            slug={docs.slug}
            query={docsQuery}
            onQuery={setDocsQuery}
            onPage={(slug, hash) => setDocs({ slug, hash })}
            onLink={(href) => void window.hearthscale.openExternal(href)}
            onBack={closeDocs}
          />
        </div>
      ) : (
        settings && (
          <div className="hs-side-nav">
            <SettingsNav
              collapsed={collapsed}
              page={settings.page}
              query={settings.query}
              visiblePages={settingsPages}
              apps={apps}
              onPage={setSettingsPage}
              onQuery={setSettingsQuery}
              onBack={closeSettings}
            />
          </div>
        )
      )}
    </div>
  );
}
