import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Terminal as Grid, type ITheme } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';

export interface TerminalHandle {
  /** Writes what the shell sent into the grid, escape sequences and all. */
  write(data: string): void;
  /** Puts the caret in the grid, so the next keystroke goes to the shell. */
  focus(): void;
  /** The text the pointer selected, empty when nothing is selected. */
  selection(): string;
  /** Puts the selection on the clipboard. */
  copy(): void;
  /** Reads the clipboard and types it as one paste, newlines and all. */
  paste(): void;
}

export interface TerminalProps {
  /** What the person typed, encoded for a pty. */
  onData: (data: string) => void;
  /** The grid the shell should be told about, after every fit. */
  onResize: (cols: number, rows: number) => void;
  /** An address the shell printed, clicked. */
  onLink: (url: string) => void;
  /** A key that changes when the theme's tokens do, so the palette is read
   *  again. The values themselves come from the tokens in force. */
  paint: string;
}

/** The sixteen ANSI colours, fixed per scheme. A program picks these by
 *  index and means "red", so they are the product's own set rather than a
 *  colourway's, and only the surface around them follows the theme. */
const ANSI_DARK = {
  black: '#3b3d45',
  red: '#e06c5c',
  green: '#5cbf6a',
  yellow: '#d3a03c',
  blue: '#5b9ce6',
  magenta: '#c07ad8',
  cyan: '#43b3c2',
  white: '#c9ccd4',
  brightBlack: '#5d616c',
  brightRed: '#ff8b7a',
  brightGreen: '#7fdc8b',
  brightYellow: '#f0c05a',
  brightBlue: '#7fb6ff',
  brightMagenta: '#dd97ee',
  brightCyan: '#68d3e0',
  brightWhite: '#f2f4f8',
} satisfies ITheme;

const ANSI_LIGHT = {
  black: '#3a3f47',
  red: '#c03a2b',
  green: '#2f7d3a',
  yellow: '#9a6b06',
  blue: '#2060c0',
  magenta: '#8b3fb0',
  cyan: '#0f6f80',
  white: '#5c6270',
  brightBlack: '#7b8290',
  brightRed: '#e04b38',
  brightGreen: '#3d9b4a',
  brightYellow: '#b8830c',
  brightBlue: '#2f78dd',
  brightMagenta: '#a352c8',
  brightCyan: '#178294',
  brightWhite: '#1a1d24',
} satisfies ITheme;

/** The shell's own colours: the surface the grid is drawn on, the ink it
 *  is set in, the caret and the selection, each from the token in force. */
function paletteOf(element: HTMLElement): ITheme {
  const tokens = getComputedStyle(element);
  const value = (name: string) => tokens.getPropertyValue(name).trim();
  const scheme = element.closest('[data-theme]')?.getAttribute('data-theme');
  return {
    ...(scheme === 'light' ? ANSI_LIGHT : ANSI_DARK),
    background: value('--win'),
    foreground: value('--text'),
    cursor: value('--text'),
    cursorAccent: value('--win'),
    selectionBackground: value('--act'),
  };
}

const fontSize = (element: HTMLElement): number =>
  parseFloat(getComputedStyle(element).getPropertyValue('--fs-mono')) || 11;

function copySelection(term: Grid): void {
  const text = term.getSelection();
  if (text) void navigator.clipboard.writeText(text);
}

/** A paste is one write, so a block of commands reaches the shell whole and
 *  bracketed-paste mode is honoured where the shell turned it on. */
function pasteClipboard(term: Grid): void {
  void navigator.clipboard.readText().then((text) => {
    if (text) term.paste(text);
  });
}

/**
 * Copy is `Ctrl+Shift+C`, and `Cmd+C` where a Mac's own copy would take
 * the empty textarea instead of the grid's selection. `Ctrl+C` is left
 * alone, so it is always the running command's interrupt, and paste is
 * left to the browser, which writes the clipboard into the textarea xterm
 * already reads.
 */
function manners(term: Grid): (event: KeyboardEvent) => boolean {
  return (event) => {
    if (event.type !== 'keydown' || event.altKey) return true;
    if (event.code === 'KeyC' && ((event.ctrlKey && event.shiftKey) || event.metaKey)) {
      event.preventDefault();
      copySelection(term);
      return false;
    }
    return true;
  };
}

/**
 * A terminal grid: `@xterm/xterm` inside our chrome, the way the browser
 * panel's `<webview>` is Chromium inside it. It draws what it is written
 * and reports what is typed; the process behind it, and every question of
 * who may start one, belongs to the surface that mounts this.
 * @category Shell
 */
export const Terminal = forwardRef<TerminalHandle, TerminalProps>(function Terminal(
  { onData, onResize, onLink, paint },
  ref,
) {
  const host = useRef<HTMLDivElement | null>(null);
  const grid = useRef<Grid | null>(null);
  const refit = useRef<() => void>(() => {});
  const data = useRef(onData);
  const resized = useRef(onResize);
  const linked = useRef(onLink);
  data.current = onData;
  resized.current = onResize;
  linked.current = onLink;

  useImperativeHandle(ref, () => ({
    write: (text: string) => grid.current?.write(text),
    focus: () => grid.current?.focus(),
    selection: () => grid.current?.getSelection() ?? '',
    copy: () => {
      if (grid.current) copySelection(grid.current);
    },
    paste: () => {
      if (grid.current) pasteClipboard(grid.current);
    },
  }));

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let live = true;
    let close = () => {};
    const fontFamily = getComputedStyle(element).getPropertyValue('--font-mono').trim();
    const open = () => {
      const term = new Grid({
        fontFamily,
        fontSize: fontSize(element),
        lineHeight: 1.25,
        cursorBlink: true,
        scrollback: 5000,
        theme: paletteOf(element),
      });
      const addon = new FitAddon();
      term.loadAddon(addon);
      // An address a program printed is a link the surface opens; the grid
      // itself navigates nowhere.
      term.loadAddon(new WebLinksAddon((_event, uri) => linked.current(uri)));
      term.attachCustomKeyEventHandler(manners(term));
      term.open(element);
      grid.current = term;
      term.onData((text) => data.current(text));
      // Every fit of a grid on screen reports its size, the first included,
      // so the shell behind it is told the size it is drawn at.
      refit.current = () => {
        if (element.clientWidth === 0 || element.clientHeight === 0) return;
        addon.fit();
        resized.current(term.cols, term.rows);
      };
      refit.current();
      // The panel is resized by a drag, by the window and by the tab strip;
      // the grid follows the box it was given rather than any one of them.
      const observer = new ResizeObserver(() => refit.current());
      observer.observe(element);
      close = () => {
        observer.disconnect();
        grid.current = null;
        refit.current = () => {};
        term.dispose();
      };
    };
    // The grid measures its cell in the font when it opens, so it opens
    // once the font is loaded, also where no text of the page used it yet.
    void document.fonts
      .load(`${fontSize(element)}px ${fontFamily}`)
      .catch(() => [])
      .then(() => {
        if (live) open();
      });
    return () => {
      live = false;
      close();
    };
  }, []);

  useEffect(() => {
    const element = host.current;
    const term = grid.current;
    if (!element || !term) return;
    term.options.theme = paletteOf(element);
    term.options.fontSize = fontSize(element);
    refit.current();
  }, [paint]);

  return <div ref={host} className="hs-terminal" style={{ width: '100%', height: '100%' }} />;
});
