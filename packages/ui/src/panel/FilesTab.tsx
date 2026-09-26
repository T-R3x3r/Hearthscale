/**
 * The Files view: a folder's tree on the right, a preview on the left,
 * read through the platform's own routes. A new tab starts in the home
 * folder, and the pointer's back and forward walk the folders the tab came
 * through. A folder opens with its rows' system icons in hand. A read the
 * platform refused says why, and a card's answer lets a retry through.
 */
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import type { FsListing } from '@hearthscale/contract';
import { SettingsSearch } from '../settings.js';
import { AttachPlusGlyph, FolderGlyph, GoGlyph, TreeChevronGlyph } from '../shell-icons.js';
import { Tip } from '../ShellMenu.js';
import { FileKindGlyph, SystemIcon, primeIcons } from './fileIcons.js';
import { PreviewBody, readPreview, useOpenWords, type Preview } from './FilePreview.js';
import { usePanelHistory } from './history.js';
import { StripButton } from './Panel.js';
import type { PanelSource, PanelTab } from './types.js';

/** Joins a segment onto a path without doubling the separator at a drive
 *  root, where the path already ends in one. */
export function joinPath(base: string, name: string): string {
  const sep = base.includes('\\') ? '\\' : '/';
  return `${base.replace(/[\\/]+$/, '')}${sep}${name}`;
}

export function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

/** The path broken into the pieces a breadcrumb can walk back through. */
function crumbs(path: string, root: string): { label: string; path: string }[] {
  const rest = path.slice(root.length).split(/[\\/]/).filter(Boolean);
  const out = [{ label: root.replace(/[\\/]+$/, '') || root, path: root }];
  let at = root;
  for (const segment of rest) {
    at = joinPath(at, segment);
    out.push({ label: segment, path: at });
  }
  return out;
}

/** The rows a folder mounts before its first measure, which are also the
 *  folders whose icons a listing asks for before it paints. */
const FIRST_ROWS = 60;
const ROW_MARGIN = 12;

/** The span of rows worth mounting, with a margin either side so a scroll
 *  lands on rows that already exist. Changing `at` returns to the top. */
function useRowWindow(at: string) {
  const box = useRef<HTMLDivElement>(null);
  const [span, setSpan] = useState({ from: 0, to: FIRST_ROWS });
  const metric = useRef<HTMLDivElement>(null);
  const [rowHeight, setRowHeight] = useState(0);

  useLayoutEffect(() => {
    const el = box.current;
    const sample = metric.current;
    if (!el || !sample) return;
    el.scrollTop = 0;
    const measure = () => {
      const height = sample.getBoundingClientRect().height;
      if (height <= 0) return;
      setRowHeight(height);
      const from = Math.max(0, Math.floor(el.scrollTop / height) - ROW_MARGIN);
      const to = from + Math.ceil(el.clientHeight / height) + ROW_MARGIN * 2;
      setSpan((span) => (span.from === from && span.to === to ? span : { from, to }));
    };
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    sizes.observe(sample);
    return () => {
      el.removeEventListener('scroll', measure);
      sizes.disconnect();
    };
  }, [at]);

  return [box, span, metric, rowHeight] as const;
}

function TreeRow({
  icon,
  name,
  onClick,
  onMenu,
}: {
  icon: ReactNode;
  name: string;
  onClick: () => void;
  onMenu?: (e: ReactMouseEvent<HTMLElement>) => void;
}) {
  return (
    <div className="hs-hovbox-ink hs-file-row" onClick={onClick} onContextMenu={onMenu}>
      {icon}
      <span className="hs-file-entry-name">{name}</span>
    </div>
  );
}

/** A files tab's mark: the system icon of its open file, else of the
 *  folder it lists. */
export function FilesTabIcon({ tab, source }: { tab: PanelTab; source: PanelSource }) {
  return tab.path ? (
    <SystemIcon
      path={tab.path}
      size={13}
      source={source.fileIcon}
      fallback={<FileKindGlyph path={tab.path} size={13} />}
    />
  ) : (
    <SystemIcon
      path={tab.folder ?? source.home}
      isDir
      size={13}
      source={source.fileIcon}
      fallback={<FolderGlyph size={13} />}
    />
  );
}

export function FilesTab({
  tab,
  source,
  onPatch,
  onAttach,
  onFileMenu,
}: {
  tab: PanelTab;
  source: PanelSource;
  onPatch: (patch: Partial<PanelTab>) => void;
  onAttach: (path: string) => void;
  onFileMenu: (path: string, e: ReactMouseEvent<HTMLElement>) => void;
}) {
  const [listing, setListing] = useState<FsListing | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const openWords = useOpenWords(source, preview?.path ?? null);
  // Only the newest request of each kind may say what the panel shows.
  const listingAsk = useRef(0);
  const previewAsk = useRef(0);
  // The folders walked through, and where in them the tree stands. A
  // folder opened any way but a step drops the folders ahead, as a
  // browser drops the pages it had gone forward to.
  const walked = useRef<string[]>([]);
  const stood = useRef(-1);

  const load = async (path: string, remember = true) => {
    const mine = ++listingAsk.current;
    let next: FsListing;
    try {
      next = await source.fsList(path);
    } catch {
      return;
    }
    await primeIcons(source.fileIcon, [
      ...next.dirs.slice(0, FIRST_ROWS).map((name) => ({
        path: joinPath(next.path, name),
        isDir: true,
      })),
      ...next.files.map((name) => ({ path: joinPath(next.path, name), isDir: false })),
    ]);
    if (mine !== listingAsk.current) return;
    if (remember && walked.current[stood.current] !== next.path) {
      walked.current = [...walked.current.slice(0, stood.current + 1), next.path];
      stood.current = walked.current.length - 1;
    }
    setFilter('');
    setListing(next);
    if (next.path !== tab.folder) onPatch({ folder: next.path });
  };

  const walk = (by: number) => {
    const to = stood.current + by;
    const path = walked.current[to];
    if (path === undefined) return;
    stood.current = to;
    void load(path, false);
  };

  usePanelHistory({ back: () => walk(-1), forward: () => walk(1) });

  const show = async (path: string) => {
    const mine = ++previewAsk.current;
    onPatch({ title: baseName(path), path });
    const next = await readPreview(source, path);
    if (mine === previewAsk.current) setPreview(next);
  };

  useEffect(() => {
    void load(tab.folder ?? (tab.path ? joinPath(tab.path, '..') : source.home));
    if (tab.path) void show(tab.path);
  }, []);

  // A card the refusal raised is answered outside this panel; its answer
  // is what makes the retry succeed.
  useEffect(
    () =>
      source.events((event) => {
        if (
          (event.type === 'grant.changed' || event.type === 'ask.changed') &&
          preview?.show === 'refused'
        ) {
          void show(preview.path);
        }
      }),
    [source, preview],
  );

  const trail = listing ? crumbs(listing.path, listing.root) : [];
  const parent = trail.length > 1 ? trail[trail.length - 2] : null;

  const entries = useMemo(() => {
    const match = (name: string) => name.toLowerCase().includes(filter.toLowerCase());
    if (!listing) return [];
    return [
      ...listing.dirs.filter(match).map((name) => ({ name, dir: true })),
      ...listing.files.filter(match).map((name) => ({ name, dir: false })),
    ];
  }, [listing, filter]);
  const [treeBox, span, rowMetric, rowHeight] = useRowWindow(`${listing?.path ?? ''}\0${filter}`);

  return (
    <>
      <div className="hs-files-toolbar">
        {typing !== null ? (
          <input
            className="hs-in hs-panel-field hs-panel-path"
            autoFocus
            value={typing}
            onChange={(e) => setTyping(e.target.value)}
            onBlur={() => setTyping(null)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const typed = typing.trim();
                if (typed) void load(typed);
                setTyping(null);
              } else if (e.key === 'Escape') setTyping(null);
            }}
          />
        ) : (
          <div
            className="hs-tabscroll hs-file-breadcrumbs"
            onClick={() => setTyping(listing?.path ?? '')}
          >
            {trail.map((crumb, i) => (
              <span className="hs-file-breadcrumb" key={crumb.path}>
                {i > 0 && <span className="hs-file-path-separator">›</span>}
                <span
                  className="hs-hovbox-ink hs-path-segment"
                  onClick={(e) => {
                    e.stopPropagation();
                    void load(crumb.path);
                  }}
                >
                  {crumb.label}
                </span>
              </span>
            ))}
            <span className="hs-file-path-tail" />
          </div>
        )}
        {preview && preview.show !== 'refused' && (
          <StripButton onClick={() => onAttach(preview.path)}>
            <AttachPlusGlyph size={14} />
            <Tip style={{ top: 32, right: 0 }} title="Add to chat" />
          </StripButton>
        )}
        {preview && (
          <StripButton onClick={() => source.openPath(preview.path)}>
            <GoGlyph size={13} />
            <Tip style={{ top: 32, right: 0 }} title={openWords} />
          </StripButton>
        )}
      </div>
      <div className="hs-rview hs-file-view">
        <div className="hs-file-preview">
          {preview ? (
            <PreviewBody preview={preview} source={source} openWords={openWords} />
          ) : (
            <div className="hs-file-preview-message">
              <div className="hs-panel-empty-content">
                <FolderGlyph className="hs-panel-dim-icon" size={36} />
                <span className="hs-panel-empty-title">Open file</span>
                <span className="hs-panel-empty-sub">Select a file from the tree</span>
              </div>
            </div>
          )}
        </div>
        <div className="hs-file-tree">
          <div className="hs-file-search-wrap">
            <SettingsSearch value={filter} placeholder="Filter files…" onChange={setFilter} />
          </div>
          <div ref={treeBox} className="hs-scroll hs-file-tree-scroll">
            <div ref={rowMetric} className="hs-file-row hs-file-row-metric" aria-hidden="true" />
            {parent && (
              <TreeRow
                icon={<TreeChevronGlyph className="hs-file-parent-icon" size={16} />}
                name={parent.label}
                onClick={() => void load(parent.path)}
              />
            )}
            <div className="hs-file-list-spacer" style={{ height: span.from * rowHeight }} />
            {listing &&
              entries.slice(span.from, span.to).map((entry) => {
                const path = joinPath(listing.path, entry.name);
                return (
                  <TreeRow
                    key={entry.name}
                    icon={
                      <SystemIcon
                        path={path}
                        isDir={entry.dir}
                        size={16}
                        source={source.fileIcon}
                        fallback={
                          entry.dir ? (
                            <FolderGlyph className="hs-panel-dim-icon" size={16} />
                          ) : (
                            <FileKindGlyph path={path} size={16} />
                          )
                        }
                      />
                    }
                    name={entry.name}
                    onClick={() => void (entry.dir ? load(path) : show(path))}
                    {...(!entry.dir && {
                      onMenu: (e: ReactMouseEvent<HTMLElement>) => {
                        e.preventDefault();
                        onFileMenu(path, e);
                      },
                    })}
                  />
                );
              })}
            <div
              className="hs-file-list-spacer"
              style={{ height: Math.max(0, entries.length - span.to) * rowHeight }}
            />
          </div>
        </div>
      </div>
    </>
  );
}
