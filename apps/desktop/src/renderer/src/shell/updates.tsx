/**
 * The renderer's half of the update flow: the state the main process
 * pushes on every transition, the three actions, and the restart sheet —
 * written once, because the ladder's update rung and the General page's
 * Restart button are the same action. The sheet asks first, with the
 * release's notes, then stays while the install drains and counts the
 * turns still finishing, until the app closes under it.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { SHUTDOWN_MS } from '@hearthscale/contract';
import { ShellConfirm, ShellWait } from '@hearthscale/ui';
import { plural } from './words.ts';

export interface Updates {
  state: UpdateState | null;
  check: () => void;
  download: () => void;
  setAuto: (on: boolean) => void;
  setChannel: (channel: UpdateState['channel']) => void;
  /** Raises the restart sheet; its Restart runs the install. */
  askRestart: () => void;
  /** The restart sheet, drawn by whichever surface raised it. */
  confirm: ReactNode;
}

/** Where an install's drain is, in words. */
export function drainWords(running: number | null): string {
  return running ? `Finishing ${plural(running, 'turn')}…` : 'Restarting…';
}

/** The release notes as plain text: the feed's HTML parsed inert, a line
 *  for each paragraph, heading and list item, and nothing of its markup
 *  run or drawn. */
function notesText(notes: string): string {
  const doc = new DOMParser().parseFromString(notes, 'text/html');
  for (const br of doc.querySelectorAll('br')) br.replaceWith('\n');
  for (const item of doc.querySelectorAll('li')) item.prepend('• ');
  for (const block of doc.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, pre, blockquote')) {
    block.append('\n');
  }
  return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}

export function useUpdates(): Updates {
  const [state, setState] = useState<UpdateState | null>(null);
  const [sheet, setSheet] = useState<'ask' | 'drain' | null>(null);

  useEffect(() => {
    const off = window.hearthscale.onUpdateChanged(setState);
    void window.hearthscale.updateState().then(setState);
    return off;
  }, []);

  const version = state?.downloadedVersion;
  const title = `Hearthscale restarts to install ${version}.`;
  const notes = state?.notes ? notesText(state.notes) : '';
  return {
    state,
    check: () => void window.hearthscale.updateCheck(),
    download: () => void window.hearthscale.updateDownload(),
    setAuto: (on: boolean) => void window.hearthscale.updateAuto(on),
    setChannel: (channel) => void window.hearthscale.updateChannel(channel),
    askRestart: () => setSheet('ask'),
    confirm:
      !state || !version ? null : sheet === 'ask' ? (
        <ShellConfirm
          title={title}
          body={
            <>
              Running turns finish first, up to {SHUTDOWN_MS / 1000} seconds. Scheduled turns do not
              run while Hearthscale restarts.
              {notes && <span className="hs-confirm-notes">{notes}</span>}
            </>
          }
          action="Restart"
          tone="primary"
          onConfirm={() => {
            setSheet('drain');
            // An install that starts never answers: the app quits. The
            // answer only arrives when it could not start.
            void window.hearthscale.updateInstall().then((next) => {
              setState(next);
              setSheet(null);
            });
          }}
          onCancel={() => setSheet(null)}
        />
      ) : sheet === 'drain' ? (
        <ShellWait title={title} body={drainWords(state.draining)} />
      ) : null,
  };
}
