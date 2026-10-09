/**
 * The live terminal: the grid, and the platform routes that carry it. The
 * shell behind it is the person's own, outside every sandbox. Opening a
 * terminal again under the same id attaches to its shell while the
 * platform holds it, and starts a new shell in the same folder when it
 * does not. The stream opens with the scrollback and continues live.
 */
import { useEffect, useRef, useState } from 'react';
import type { TerminalFrame, TerminalSnapshot } from '@hearthscale/contract';
import { Notice } from './Notice.js';
import { TerminalGlyph } from './shell-icons.js';
import { MDivider, MItem } from './ShellMenu.js';
import { Terminal, type TerminalHandle } from './Terminal.js';

/** How a live terminal reaches the platform's shells. */
export interface TerminalSource {
  open(body: { id: string; cwd: string; cols: number; rows: number }): Promise<TerminalSnapshot>;
  /** Reads one terminal's frames until the returned function is called;
   *  `onGone` says the platform holds no shell under the id. */
  stream(id: string, onFrame: (frame: TerminalFrame) => void, onGone: () => void): () => void;
  write(id: string, data: string): Promise<void>;
  resize(id: string, cols: number, rows: number): Promise<void>;
  close(id: string): Promise<void>;
  /** The keys that copy from a terminal and paste into it on this
   *  platform, as the person reads them. */
  keys: { copy: string; paste: string };
  openExternal(url: string): void;
}

/** The least time between two sizes sent to the shell while its grid is
 *  resized. */
const RESIZE_PACE_MS = 100;

/** What the terminal says about a shell that has ended: the code it ended
 *  with, or nothing for one the platform no longer holds. */
function exitedTerminal(code: number | null): string {
  return code === null ? 'This shell has ended.' : `This shell exited (code ${code}).`;
}

/** @category Shell */
export function LiveTerminal({
  id,
  cwd,
  source,
  onQuote,
}: {
  id: string;
  /** The folder the shell starts in. */
  cwd: string;
  source: TerminalSource;
  onQuote: (shell: string, text: string) => void;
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
  const folder = useRef(cwd);

  /** Tells the shell the grid's size when it changed since the shell was
   *  last told; answers whether it did. */
  const tell = (): boolean => {
    const { cols, rows } = size.current;
    if (!running.current || (cols === sent.current.cols && rows === sent.current.rows)) {
      return false;
    }
    sent.current = { cols, rows };
    void source.resize(id, cols, rows).catch(() => {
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

  // A terminal out of sight opens its shell when it is first shown, at
  // the size it is drawn at.
  useEffect(() => {
    if (!sized) return;
    let live = true;
    let stop: (() => void) | null = null;
    void (async () => {
      const asked = { ...size.current };
      try {
        await source.open({ id, cwd: folder.current, ...asked });
      } catch (e) {
        if (!live) return;
        setRefusal(e instanceof Error ? e.message : String(e));
        return;
      }
      if (!live) return;
      sent.current = asked;
      setRefusal(null);
      stop = source.stream(
        id,
        (frame) => {
          if (frame.type === 'snapshot') {
            running.current = frame.snapshot.status === 'running';
            shell.current = frame.snapshot.shell;
            folder.current = frame.snapshot.cwd;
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
  }, [id, sized, attempt]);

  // A shell that ended is still held under its id with its scrollback, and
  // opening that id would answer the same ended snapshot: the terminal
  // drops it first, so the same id starts a new shell in the same folder.
  const restart = async () => {
    await source.close(id).catch(() => {});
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
    void source.write(id, data).then(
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
              chip={source.keys.copy}
              disabled={!menu.selection}
              onClick={() => grid.current?.copy()}
            />
            <MItem label="Paste" chip={source.keys.paste} onClick={() => grid.current?.paste()} />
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
              <button type="button" className="hs-link" onClick={() => void restart()}>
                Restart
              </button>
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
