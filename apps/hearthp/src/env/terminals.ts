/**
 * The terminals a surface opened: one pty per client-chosen id, the
 * scrollback ring a re-attach is given, and the listeners its output is
 * coalesced to. A terminal is the user's own shell — this process's
 * account, permissions and environment, outside every sandbox — and
 * nothing in the tool plane can reach one.
 *
 * One terminal belongs to one attachment: ids are the client's, so a
 * second attachment naming the same id is refused rather than sharing a
 * writer, and an attachment that ends takes its terminals with it, as an
 * app that is removed takes the terminals opened for it.
 */
import { basename, join } from 'node:path';
import { spawn, type IPty } from 'node-pty';
import type { TerminalFrame, TerminalSnapshot } from '@hearthscale/contract';

/** The scrollback a re-attach is given, in lines. */
const HISTORY_LINES = 5000;

/** Output accrues for this long, then one frame carries all of it. A pty
 *  writes in far smaller pieces than a screen can show. */
const FLUSH_MS = 16;

interface Session {
  id: string;
  app: string;
  cwd: string;
  /** The shell's own name, which the tab is titled after. */
  shell: string;
  /** The surface that opened it, as the principal names itself. */
  surface: string;
  pty: IPty;
  status: 'running' | 'exited';
  exitCode: number | null;
  history: string;
  historyLines: number;
  pending: string;
  timer: NodeJS.Timeout | null;
  listeners: Set<Listener>;
}

/** One stream of a terminal: its frames, and its end when the terminal
 *  is closed under it. */
interface Listener {
  frame(frame: TerminalFrame): void;
  closed(): void;
}

export type TerminalOpen =
  { ok: true; snapshot: TerminalSnapshot } | { ok: false; error: 'terminal.bound' };

/** Whether a keystroke or a resize reached a shell: the terminal is
 *  unknown, or it is one whose shell has ended. */
export type TerminalReach = 'ok' | 'missing' | 'exited';

/** The shell a terminal starts, as an absolute path. Windows resolves
 *  PowerShell from `SystemRoot`; everywhere else it is the user's own
 *  `$SHELL`, and an unset one is an error rather than a guess. */
export function shellPath(): string {
  if (process.platform === 'win32') {
    const root = process.env.SystemRoot;
    if (!root) throw new Error('SystemRoot is not set, so PowerShell cannot be resolved');
    return join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  }
  const shell = process.env.SHELL;
  if (!shell) throw new Error('SHELL is not set, so this account names no shell to start');
  return shell;
}

/** How the terminal names the shell it runs: PowerShell, zsh, bash. */
function shellName(path: string): string {
  return process.platform === 'win32' ? 'PowerShell' : basename(path);
}

export class Terminals {
  private readonly sessions = new Map<string, Session>();

  /** Opens a terminal under the client's id, or re-attaches the surface
   *  that holds it: the same id from another surface is refused, because
   *  keystrokes and resizes have exactly one writer. */
  open(spec: {
    id: string;
    app: string;
    cwd: string;
    cols: number;
    rows: number;
    surface: string;
  }): TerminalOpen {
    const held = this.sessions.get(spec.id);
    if (held) {
      if (held.surface !== spec.surface) return { ok: false, error: 'terminal.bound' };
      if (held.status === 'running') held.pty.resize(spec.cols, spec.rows);
      return { ok: true, snapshot: snapshotOf(held) };
    }
    const path = shellPath();
    const env: Record<string, string> = { TERM: 'xterm-256color', COLORTERM: 'truecolor' };
    for (const [key, value] of Object.entries(process.env)) {
      if (value !== undefined && key !== 'TERM' && key !== 'COLORTERM') env[key] = value;
    }
    const pty = spawn(path, [], {
      name: 'xterm-256color',
      cols: spec.cols,
      rows: spec.rows,
      cwd: spec.cwd,
      env,
    });
    const session: Session = {
      id: spec.id,
      app: spec.app,
      cwd: spec.cwd,
      shell: shellName(path),
      surface: spec.surface,
      pty,
      status: 'running',
      exitCode: null,
      history: '',
      historyLines: 0,
      pending: '',
      timer: null,
      listeners: new Set(),
    };
    pty.onData((data) => this.accrue(session, data));
    pty.onExit(({ exitCode }) => {
      this.flush(session);
      session.status = 'exited';
      session.exitCode = exitCode;
      this.emit(session, { type: 'exited', exitCode });
    });
    this.sessions.set(spec.id, session);
    return { ok: true, snapshot: snapshotOf(session) };
  }

  snapshot(id: string): TerminalSnapshot | null {
    const session = this.sessions.get(id);
    return session ? snapshotOf(session) : null;
  }

  /** The attachment that holds a terminal, or null for none. */
  holderOf(id: string): string | null {
    return this.sessions.get(id)?.surface ?? null;
  }

  /** Ends every terminal an attachment held. */
  closeFor(surface: string): void {
    for (const [id, session] of this.sessions) if (session.surface === surface) this.close(id);
  }

  /** Ends every terminal opened for an app. */
  closeApp(app: string): void {
    for (const [id, session] of this.sessions) if (session.app === app) this.close(id);
  }

  /** Streams one terminal: the caller writes the snapshot frame itself,
   *  then every frame this hands the listener until it detaches, or until
   *  the terminal is closed. */
  attach(id: string, listener: Listener): (() => void) | null {
    const session = this.sessions.get(id);
    if (!session) return null;
    session.listeners.add(listener);
    return () => session.listeners.delete(listener);
  }

  write(id: string, data: string): TerminalReach {
    const session = this.sessions.get(id);
    if (!session) return 'missing';
    if (session.status === 'exited') return 'exited';
    session.pty.write(data);
    return 'ok';
  }

  resize(id: string, cols: number, rows: number): TerminalReach {
    const session = this.sessions.get(id);
    if (!session) return 'missing';
    if (session.status === 'exited') return 'exited';
    session.pty.resize(cols, rows);
    return 'ok';
  }

  /** Kills the shell and its children and forgets the scrollback. */
  close(id: string): boolean {
    const session = this.sessions.get(id);
    if (!session) return false;
    this.sessions.delete(id);
    if (session.timer) clearTimeout(session.timer);
    for (const listener of session.listeners) listener.closed();
    session.listeners.clear();
    if (session.status === 'running') session.pty.kill();
    return true;
  }

  /** Ends every terminal and resolves once each running shell has exited,
   *  so the process that holds the terminals outlives none of them. */
  async closeAll(): Promise<void> {
    const exits = [...this.sessions.values()]
      .filter((session) => session.status === 'running')
      .map((session) => new Promise<void>((resolve) => session.pty.onExit(() => resolve())));
    for (const id of [...this.sessions.keys()]) this.close(id);
    await Promise.all(exits);
  }

  private accrue(session: Session, data: string): void {
    session.pending += data;
    if (session.timer) return;
    session.timer = setTimeout(() => this.flush(session), FLUSH_MS);
  }

  private flush(session: Session): void {
    if (session.timer) {
      clearTimeout(session.timer);
      session.timer = null;
    }
    const data = session.pending;
    if (data === '') return;
    session.pending = '';
    this.remember(session, data);
    this.emit(session, { type: 'output', data });
  }

  /** The ring: the last `HISTORY_LINES` lines of everything written, kept
   *  whole so a re-attach replays the escape sequences as they came. */
  private remember(session: Session, data: string): void {
    session.history += data;
    for (const character of data) if (character === '\n') session.historyLines++;
    while (session.historyLines > HISTORY_LINES) {
      const cut = session.history.indexOf('\n');
      if (cut === -1) break;
      session.history = session.history.slice(cut + 1);
      session.historyLines--;
    }
  }

  private emit(session: Session, frame: TerminalFrame): void {
    for (const listener of session.listeners) listener.frame(frame);
  }
}

function snapshotOf(session: Session): TerminalSnapshot {
  return {
    id: session.id,
    app: session.app,
    cwd: session.cwd,
    shell: session.shell,
    status: session.status,
    history: session.history + session.pending,
    exitCode: session.exitCode,
  };
}
