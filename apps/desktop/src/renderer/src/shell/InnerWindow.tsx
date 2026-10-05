/**
 * The inner window: the page layer, the daemon's notice, the requests
 * that float, and the workspace.
 */
import { BrowserPages, Button, Card, RestartGlyph } from '@hearthscale/ui';
import { useShell } from './context.ts';
import { WorkspaceView } from './workspace/WorkspaceView.tsx';

export function InnerWindow() {
  const shell = useShell();
  const { daemon, restarting, setRestarting } = shell.platform;
  const { pageHost, browserPages, patchPage } = shell.panels;
  const { floatingAsks, askPanel } = shell.asks;
  return (
    <div className="hs-window-wrap">
      <div className="hs-window-tiles">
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
          <div className="hs-ask-float">{askPanel(floatingAsks, 'floating', null)}</div>
        )}
        <WorkspaceView />
      </div>
    </div>
  );
}
