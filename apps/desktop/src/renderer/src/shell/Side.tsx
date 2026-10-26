/**
 * The side column: the rail, which marks the app in front unless a page
 * of the shell's own is in front of the focused tile, and opens an app's
 * menu on a right click of its plate.
 */
import { Mark, Rail } from '@hearthscale/ui';
import { useShell } from './context.ts';
import { useLadder } from './rail/ladder.tsx';
import { appOpened } from './telemetry.ts';

export function Side() {
  const shell = useShell();
  const { setSdrag } = shell.frame;
  const { openMarket } = shell.pages;
  const { frontPage } = shell.workspace;
  const { shellApps, setAppOrder, selAppId, openApp } = shell.sessions;
  const { openMenu } = shell.menus;
  const ladder = useLadder();
  return (
    <div className="hs-side">
      <Rail
        top={<Mark />}
        apps={shellApps.map((a) => ({
          id: a.id,
          name: a.name,
          mark: a.logo,
          bypass: shell.platform.levels?.apps[a.id] === 'bypass',
        }))}
        active={frontPage ? null : selAppId}
        onOpen={(app) => {
          appOpened(app, 'rail', shell.platform.apps);
          openApp(app);
        }}
        onMenu={(app, e) => openMenu('rail', app, e)}
        onReorder={setAppOrder}
        onDragging={setSdrag}
        ladder={ladder.rungs}
        notice={ladder.notice}
        onMarketplace={() => openMarket()}
      />
      {ladder.sheet}
    </div>
  );
}
