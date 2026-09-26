/**
 * A terminal tab: the grid, and the platform routes that carry it. The
 * shell behind it is the person's own, outside every sandbox, which is
 * what the card that allowed it said. The pty's id is the tab's: opening
 * the tab again attaches to its shell while the platform holds it, and
 * starts a new shell in the same folder when it does not. The stream
 * opens with the scrollback and continues live.
 */
import { useEffect, useRef, useState } from 'react';
import { Notice, GoldActionButton } from '../Notice.js';
import { TerminalGlyph } from '../shell-icons.js';
import { MDivider, MItem } from '../ShellMenu.js';
import { Terminal, type TerminalHandle } from '../Terminal.js';
import { baseName } from './FilesTab.js';
import type { PanelRefusal, PanelSource, PanelTab } from './types.js';

/** The least time between two sizes sent to the shell while its grid is
 *  resized. */
const RESIZE_PACE_MS = 100;

/** What the panel says about a shell that has ended: the code it ended
 *  with, or nothing for one the platform no longer holds. */
function exitedTerminal(code: number | null): string {
  return code === null ? 'This shell has ended.' : `This shell exited (code ${code}).`;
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
  /** The grid's size, and the size the shell was last told. */
  const size = useRef({ cols: 80, rows: 24 });
  const sent = useRef({ cols: 0, rows: 0 });
  const pacing = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The grid has a size of its own: it is on screen and fitted. */
  const [sized, setSized] = useState(false);
  const running = useRef(false);
  const shell = useRef('');
  const [refusal, setRefusal] = useState<string | null>(null);
  const [exit, setExit] = useState<{ code: number | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [menu, setMenu] = useState<{ x: number; y: number; selection: string } | null>(null);
  const patch = useRef(onPatch);
  patch.current = onPatch;
  // A tab the launcher opened names no folder, and the person's own is
  // the one folder every install has been shown.
  const folder = useRef(tab.term?.cwd ?? source.home);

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

  /** Tells the shell the grid's size when it changed since the shell was
   *  last told; answers whether it did. */
  const tell = (): boolean => {
    const { cols, rows } = size.current;
    if (!running.current || (cols === sent.current.cols && rows === sent.current.rows)) {
      return false;
    }
    sent.current = { cols, rows };
    void source.terminalResize(tab.id, cols, rows).catch(() => {
      running.current = false;
    });
    return true;
  };
  /** A resize is told at once, then at most once per pace, and the size
   *  the grid settles on is told last. */
  const pace = () => {
    pacing.current = tell() ? setTimeout(pace, RESIZE_PACE_MS) : null;
  };
  useEffect(
    () => () => {
      if (pacing.current) clearTimeout(pacing.current);
    },
    [],
  );

  // A tab out of sight opens its shell when it is first shown, at the
  // size it is drawn at.
  useEffect(() => {
    if (!sized) return;
    let live = true;
    let stop: (() => void) | null = null;
    void (async () => {
      const asked = { ...size.current };
      try {
        await source.terminalOpen({ id: tab.id, cwd: folder.current, ...asked });
      } catch (e) {
        if (!live) return;
        setRefusal((e as PanelRefusal).message ?? String(e));
        return;
      }
      if (!live) return;
      sent.current = asked;
      setRefusal(null);
      stop = source.terminalStream(
        tab.id,
        (frame) => {
          if (frame.type === 'snapshot') {
            running.current = frame.snapshot.status === 'running';
            shell.current = frame.snapshot.shell;
            folder.current = frame.snapshot.cwd;
            patch.current({
              title: `${frame.snapshot.shell} in ${baseName(frame.snapshot.cwd)}`,
              term: { cwd: frame.snapshot.cwd },
            });
            grid.current?.write(frame.snapshot.history);
            if (frame.snapshot.status === 'exited') setExit({ code: frame.snapshot.exitCode });
            if (pacing.current === null) pace();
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
  }, [tab.id, sized, attempt]);

  // A shell that ended is still held under its id with its scrollback, and
  // opening that id would answer the same ended snapshot: the tab drops it
  // first, so the same id starts a new shell in the same folder.
  const restart = async () => {
    await source.terminalClose(tab.id).catch(() => {});
    setExit(null);
    setAttempt((n) => n + 1);
  };

  // Keys reach the shell in the order they were typed: one write is on
  // its way at a time, and what is typed meanwhile leaves with the next.
  const outbox = useRef({ held: '', busy: false });
  const flush = () => {
    const box = outbox.current;
    if (box.busy || !box.held || !running.current) return;
    const data = box.held;
    box.held = '';
    box.busy = true;
    void source.terminalWrite(tab.id, data).then(
      () => {
        box.busy = false;
        flush();
      },
      () => {
        box.busy = false;
        running.current = false;
      },
    );
  };
  const send = (data: string) => {
    if (!running.current) return;
    outbox.current.held += data;
    flush();
  };

  const fitTo = (cols: number, rows: number) => {
    size.current = { cols, rows };
    setSized(true);
    if (pacing.current === null) pace();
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
            <MItem
              label="Copy"
              chip={source.terminalKeys.copy}
              disabled={!menu.selection}
              onClick={() => grid.current?.copy()}
            />
            <MItem
              label="Paste"
              chip={source.terminalKeys.paste}
              onClick={() => grid.current?.paste()}
            />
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
