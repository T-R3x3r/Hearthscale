/**
 * The side column: the rail, which marks the app in front unless a page
 * of the shell's own is in front of the focused tile.
 */
import { Mark, Rail } from '@hearthscale/ui';
import { useShell } from './context.ts';
import { useLadder } from './rail/ladder.tsx';

export function Side() {
  const shell = useShell();
  const { setSdrag } = shell.frame;
  const { openMarket } = shell.pages;
  const { frontPage } = shell.workspace;
  const { shellApps, setAppOrder, selAppId, openApp } = shell.sessions;
  const ladder = useLadder();
  return (
    <div className="hs-side">
      <Rail
        top={<Mark />}
        apps={shellApps.map((a) => ({ id: a.id, name: a.name, mark: a.logo }))}
        active={frontPage ? null : selAppId}
        onOpen={openApp}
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
