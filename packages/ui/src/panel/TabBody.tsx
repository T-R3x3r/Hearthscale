/**
 * One panel tab as a tile shows it: its body (a browser page, the files of
 * a folder, a diff or a terminal) and its mark. The host keeps the tab's
 * state and hears each change the body reports.
 */
import { useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { BranchGlyph, GlobeGlyph, TerminalGlyph } from '../shell-icons.js';
import { BrowserTab } from './BrowserTab.js';
import { DiffTab } from './DiffTab.js';
import { FilesTab, FilesTabIcon } from './FilesTab.js';
import { RegisterHistory, type PanelHistory } from './history.js';
import type { ReviewComment } from './review.js';
import { TerminalTab } from './TerminalTab.js';
import type { DiffSource, PanelSource, PanelTab } from './types.js';

export interface PanelTabBodyProps {
  tab: PanelTab;
  /** The tab is in front of its tile, where a browser tab's page lies. */
  shown: boolean;
  source: PanelSource;
  onPatch: (patch: Partial<PanelTab>) => void;
  /** A browser tab asked for a new browser tab beside it. */
  onNewTab: () => void;
  /** The body declared its way back and forward, or withdrew it with null;
   *  the host keeps one identity of this function per tab. */
  onHistory: (history: PanelHistory | null) => void;
  /** Hands a file to the composer as an attachment of the next message. */
  onAttach: (path: string) => void;
  /** A file row was pressed with the secondary button; the host opens its
   *  menu at the row. */
  onFileMenu: (path: string, e: ReactMouseEvent<HTMLElement>) => void;
  /** Hands a terminal selection to the composer, under the shell's name. */
  onQuote: (shell: string, text: string) => void;
  /** Hands rows of a diff the person commented on to the composer. */
  onComment: (comment: ReviewComment) => void;
  /** A diff was read again; comments whose rows moved are let go. */
  onPatchRead: (source: DiffSource, patch: string) => void;
}

/** @category Shell */
export function PanelTabBody({
  tab,
  shown,
  source,
  onPatch,
  onNewTab,
  onHistory,
  onAttach,
  onFileMenu,
  onQuote,
  onComment,
  onPatchRead,
}: PanelTabBodyProps) {
  return (
    <div className="hs-panel-view-slot">
      <RegisterHistory.Provider value={onHistory}>
        {tab.kind === 'browser' ? (
          <BrowserTab
            tab={tab}
            shown={shown}
            source={source}
            onPatch={onPatch}
            onNewTab={onNewTab}
          />
        ) : tab.kind === 'files' ? (
          <FilesTab
            tab={tab}
            source={source}
            onPatch={onPatch}
            onAttach={onAttach}
            onFileMenu={onFileMenu}
          />
        ) : tab.kind === 'diff' ? (
          <DiffTab
            tab={tab}
            source={source}
            onPatch={onPatch}
            onComment={onComment}
            onPatchRead={onPatchRead}
          />
        ) : tab.kind === 'terminal' ? (
          <TerminalTab tab={tab} source={source} onQuote={onQuote} onPatch={onPatch} />
        ) : null}
      </RegisterHistory.Provider>
    </div>
  );
}

/** A tab's own picture, `size` pixels square: a page's favicon or the
 *  mark a view gave its tab, and `fallback` while it fails to load. */
export function TabPicture({
  src,
  size,
  fallback,
}: {
  src: string;
  size: number;
  fallback: ReactNode;
}) {
  const [dead, setDead] = useState<string | null>(null);
  return src !== dead ? (
    <img
      className="hs-panel-favicon"
      src={src}
      alt=""
      width={size}
      height={size}
      onError={() => setDead(src)}
    />
  ) : (
    fallback
  );
}

/** A panel tab's mark, `size` pixels square: a page's favicon, or the
 *  globe while it has none or its picture fails; the branch, the terminal,
 *  or the files tab's system icon. */
export function PanelTabMark({
  tab,
  source,
  size,
}: {
  tab: PanelTab;
  source: PanelSource;
  size: number;
}) {
  if (tab.kind === 'browser') {
    return tab.icon ? (
      <TabPicture src={tab.icon} size={size} fallback={<GlobeGlyph size={size} />} />
    ) : (
      <GlobeGlyph size={size} />
    );
  }
  if (tab.kind === 'diff') return <BranchGlyph size={size} />;
  if (tab.kind === 'terminal') return <TerminalGlyph size={size} />;
  if (tab.kind === 'files') return <FilesTabIcon tab={tab} source={source} size={size} />;
  return null;
}
