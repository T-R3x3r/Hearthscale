/**
 * A terminal tab: the grid, and the platform routes that carry it. The
 * shell behind it is the person's own, outside every sandbox, which is
 * what the card that allowed it said. The pty's id is the tab's, so
 * re-attaching needs nothing to correlate: the stream opens with the
 * scrollback and continues live.
 */
import { useEffect, useRef, useState } from 'react';
import { Notice, GoldActionButton } from '../Notice.js';
import { TerminalGlyph } from '../shell-icons.js';
import { MDivider, MItem } from '../ShellMenu.js';
import { Terminal, type TerminalHandle } from '../Terminal.js';
import { baseName } from './FilesTab.js';
import type { PanelRefusal, PanelSource, PanelTab } from './types.js';

/** What the panel says about a shell that has ended: the code it ended
 *  with, or, for one the platform no longer holds, when it went. */
function exitedTerminal(code: number | null): string {
  return code === null
    ? 'This shell exited when Hearthscale last closed.'
    : `This shell exited (code ${code}).`;
}

export function TerminalTab({
  tab,
  source,
  onQuote,
  onPatch,
}: {
  tab: PanelTab;
  source: PanelSource;
  onQuote: (shell: string, text: string) => void;
  onPatch: (patch: Partial<PanelTab>) => void;
}) {
  const grid = useRef<TerminalHandle | null>(null);
  const size = useRef({ cols: 80, rows: 24 });
  const running = useRef(true);
  const shell = useRef('');
  const [refusal, setRefusal] = useState<string | null>(null);
  const [exit, setExit] = useState<{ code: number | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [menu, setMenu] = useState<{ x: number; y: number; selection: string } | null>(null);
  const patch = useRef(onPatch);
  patch.current = onPatch;
  // A tab the launcher opened names no folder, and the person's own is
  // the one folder every install has been shown.
  const cwd = tab.term?.cwd ?? source.home;
  // A tab whose record names a folder has run a shell before, so it looks
  // for that shell rather than starting one; a restart is the person
  // asking for the new shell.
  const reattach = useRef(tab.term !== undefined);

  // The card the refusal raised is answered outside this panel; the grant
  // it mints is what makes the retry succeed.
  useEffect(
    () =>
      source.events((event) => {
        if ((event.type === 'grant.changed' || event.type === 'ask.changed') && refusal) {
          setAttempt((n) => n + 1);
        }
      }),
    [source, refusal],
  );

  useEffect(() => {
    let live = true;
    let stop: (() => void) | null = null;
    void (async () => {
      if (!reattach.current) {
        try {
          await source.terminalOpen({
            id: tab.id,
            cwd,
            cols: size.current.cols,
            rows: size.current.rows,
          });
        } catch (e) {
          if (!live) return;
          setRefusal((e as PanelRefusal).message ?? String(e));
          return;
        }
        if (!live) return;
        setRefusal(null);
        reattach.current = true;
      }
      stop = source.terminalStream(
        tab.id,
        (frame) => {
          if (frame.type === 'snapshot') {
            running.current = frame.snapshot.status === 'running';
            shell.current = frame.snapshot.shell;
            patch.current({
              title: `${frame.snapshot.shell} in ${baseName(frame.snapshot.cwd)}`,
              term: { cwd: frame.snapshot.cwd },
            });
            grid.current?.write(frame.snapshot.history);
            if (frame.snapshot.status === 'exited') setExit({ code: frame.snapshot.exitCode });
          } else if (frame.type === 'output') grid.current?.write(frame.data);
          else {
            running.current = false;
            setExit({ code: frame.exitCode });
          }
        },
        () => {
          running.current = false;
          setExit({ code: null });
        },
      );
      grid.current?.focus();
    })();
    return () => {
      live = false;
      stop?.();
    };
  }, [tab.id, cwd, attempt]);

  const restart = async () => {
    await source.terminalClose(tab.id).catch(() => {});
    reattach.current = false;
    setExit(null);
    setAttempt((n) => n + 1);
  };

  const send = (data: string) => {
    if (!running.current) return;
    void source.terminalWrite(tab.id, data).catch(() => {
      running.current = false;
    });
  };

  const fitTo = (cols: number, rows: number) => {
    size.current = { cols, rows };
    if (!running.current) return;
    void source.terminalResize(tab.id, cols, rows).catch(() => {
      running.current = false;
    });
  };

  return (
    <div
      className="hs-rview hs-terminal-view"
      onContextMenu={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        e.preventDefault();
        setMenu({
          x: e.clientX - box.left,
          y: e.clientY - box.top,
          selection: grid.current?.selection() ?? '',
        });
      }}
    >
      <div className="hs-terminal-grid">
        <Terminal
          ref={grid}
          paint={source.paint}
          onData={send}
          onResize={fitTo}
          onLink={(url) => source.openExternal(url)}
        />
      </div>
      {menu && (
        <div
          className="hs-terminal-menu-backdrop"
          onClick={() => setMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu(null);
          }}
        >
          <div
            className="hs-menu hs-panel-menu hs-terminal-context-menu"
            style={{ left: menu.x, top: menu.y }}
          >
            <MItem label="Copy" disabled={!menu.selection} onClick={() => grid.current?.copy()} />
            <MItem label="Paste" onClick={() => grid.current?.paste()} />
            <MDivider />
            <MItem
              label="Send selection to the composer"
              disabled={!menu.selection}
              onClick={() => onQuote(shell.current, menu.selection)}
            />
          </div>
        </div>
      )}
      {exit && (
        <div className="hs-terminal-status">
          <div className="hs-terminal-paste">
            <Notice>
              {exitedTerminal(exit.code)}
              <GoldActionButton onClick={() => void restart()}>Restart</GoldActionButton>
            </Notice>
          </div>
        </div>
      )}
      {refusal && (
        <div className="hs-terminal-overlay">
          <div className="hs-terminal-refusal">
            <TerminalGlyph className="hs-panel-muted-icon" size={20} />
            <span className="hs-panel-refusal-text">{refusal}</span>
            <span
              className="hs-hovink hs-inkmut hs-terminal-retry"
              onClick={() => setAttempt((n) => n + 1)}
            >
              Try again
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
