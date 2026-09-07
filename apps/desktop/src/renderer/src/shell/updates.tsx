/**
 * The renderer's half of the update flow: the state the main process
 * pushes on every transition, the three actions, and the restart
 * confirmation — written once, because the title bar's mark and the
 * General page's Restart button are the same action.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { ShellConfirm } from '@hearthscale/ui';

export interface Updates {
  state: UpdateState | null;
  check: () => void;
  download: () => void;
  setAuto: (on: boolean) => void;
  /** Raises the restart confirmation; confirming runs the install. */
  askRestart: () => void;
  /** The confirmation, drawn by whichever surface raised it. */
  confirm: ReactNode;
}

export function useUpdates(): Updates {
  const [state, setState] = useState<UpdateState | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    const off = window.hearthscale.onUpdateChanged(setState);
    void window.hearthscale.updateState().then(setState);
    return off;
  }, []);

  const version = state?.downloadedVersion;
  return {
    state,
    check: () => void window.hearthscale.updateCheck(),
    download: () => void window.hearthscale.updateDownload(),
    setAuto: (on: boolean) => void window.hearthscale.updateAuto(on),
    askRestart: () => setAsking(true),
    confirm:
      asking && version ? (
        <ShellConfirm
          title={`Hearthscale restarts to install ${version}.`}
          body="Running turns finish first, up to 30 seconds. Scheduled turns do not run while Hearthscale restarts."
          action="Restart"
          onConfirm={() => {
            setAsking(false);
            // An install that starts never answers: the app quits. The
            // answer only arrives when it could not start.
            void window.hearthscale.updateInstall().then(setState);
          }}
          onCancel={() => setAsking(false)}
        />
      ) : null,
  };
}
