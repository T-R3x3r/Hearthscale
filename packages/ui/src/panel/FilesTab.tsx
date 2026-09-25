/**
 * The Files view: a folder's tree on the right, a preview on the left,
 * read through the platform's own routes. A read the platform refused
 * names the card that lets a retry through.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SettingsSearch } from '../settings.js';
import {
  AttachPlusGlyph,
  DocGlyph,
  FolderGlyph,
  GoGlyph,
  LockClosedGlyph,
  TreeChevronGlyph,
} from '../shell-icons.js';
import { Tip } from '../ShellMenu.js';
import { StripButton } from './Panel.js';
import type { PanelRefusal, PanelSource, PanelTab } from './types.js';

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

/** A size at the largest unit that still leaves a number worth reading. */
function fileSize(bytes: number): string {
  const units = ['bytes', 'KB', 'MB', 'GB', 'TB'];
  let n = bytes;
  let unit = 0;
  while (n >= 1024 && unit < units.length - 1) {
    n /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? n : n.toFixed(n < 10 ? 1 : 0)} ${units[unit]}`;
}

const ROW_MARGIN = 12;

/** The span of rows worth mounting, with a margin either side so a scroll
 *  lands on rows that already exist. Changing `at` returns to the top. */
function useRowWindow(at: string) {
  const box = useRef<HTMLDivElement>(null);
  const [span, setSpan] = useState({ from: 0, to: 60 });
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

function TreeRow({ icon, name, onClick }: { icon: ReactNode; name: string; onClick: () => void }) {
  return (
    <div className="hs-hovbox-ink hs-file-row" onClick={onClick}>
      {icon}
      <span className="hs-file-entry-name">{name}</span>
    </div>
  );
}

/** A file the platform would not read, and the way to open it. */
function RefusedRead({ path, reason }: { path: string; reason: string }) {
  return (
    <div className="hs-document-refusal">
      <div className="hs-document-refusal-content">
        <LockClosedGlyph className="hs-panel-muted-icon" size={20} />
        <span className="hs-document-refusal-title">{baseName(path)}</span>
        <span className="hs-panel-refusal-text">{reason}</span>
      </div>
    </div>
  );
}

interface Preview {
  path: string;
  text?: string;
  binary?: boolean;
  /** The read was refused; a card is open and approving it lets a retry read. */
  denied?: string;
  size: number;
}

export function FilesTab({
  tab,
  source,
  onPatch,
  onAttach,
}: {
  tab: PanelTab;
  source: PanelSource;
  onPatch: (patch: Partial<PanelTab>) => void;
  onAttach: (path: string) => void;
}) {
  const [listing, setListing] = useState<Awaited<ReturnType<PanelSource['fsList']>> | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  // Only the newest request of each kind may say what the panel shows.
  const listingAsk = useRef(0);
  const previewAsk = useRef(0);

  const load = async (path?: string) => {
    const mine = ++listingAsk.current;
    let next;
    try {
      next = await source.fsList(path);
    } catch {
      return;
    }
    if (mine !== listingAsk.current) return;
    setFilter('');
    setListing(next);
  };

  const show = async (path: string) => {
    const mine = ++previewAsk.current;
    onPatch({ title: baseName(path), path });
    try {
      const read = await source.fsRead(path);
      if (mine !== previewAsk.current) return;
      setPreview({
        path,
        size: read.size,
        binary: read.binary,
        ...(read.text !== undefined && { text: read.text }),
      });
    } catch (e) {
      if (mine !== previewAsk.current) return;
      const refusal = e as PanelRefusal;
      setPreview({ path, size: 0, denied: refusal.message ?? String(e) });
    }
  };

  useEffect(() => {
    if (tab.path) {
      void load(joinPath(tab.path, '..'));
      void show(tab.path);
    } else void load();
  }, []);

  // A card the refusal raised is answered outside this panel; its answer
  // is what makes the retry succeed.
  useEffect(
    () =>
      source.events((event) => {
        if ((event.type === 'grant.changed' || event.type === 'ask.changed') && preview?.denied) {
          void show(preview.path);
        }
      }),
    [source, preview?.denied, preview?.path],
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
                void load(typing.trim());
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
        {preview && !preview.denied && (
          <StripButton onClick={() => onAttach(preview.path)}>
            <AttachPlusGlyph size={14} />
            <Tip style={{ top: 32, right: 0 }} title="Add to chat" />
          </StripButton>
        )}
        {preview && (
          <StripButton onClick={() => source.openPath(preview.path)}>
            <GoGlyph size={13} />
            <Tip style={{ top: 32, right: 0 }} title="Open with the system app" />
          </StripButton>
        )}
      </div>
      <div className="hs-rview hs-file-view">
        <div className="hs-file-preview">
          {preview ? (
            preview.denied ? (
              <RefusedRead path={preview.path} reason={preview.denied} />
            ) : preview.binary ? (
              <div className="hs-file-preview-message">
                <div className="hs-file-preview-content">
                  <span className="hs-panel-empty-sub">
                    {baseName(preview.path)}, {fileSize(preview.size)}
                  </span>
                  <button
                    className="hs-glassbtn hs-preview-open"
                    onClick={() => source.openPath(preview.path)}
                  >
                    <DocGlyph size={13} />
                    Open with the system app
                  </button>
                </div>
              </div>
            ) : (
              <pre className="hs-scroll hs-file-source">{preview.text}</pre>
            )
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
                icon={<TreeChevronGlyph className="hs-file-parent-icon" size={11} />}
                name={parent.label}
                onClick={() => void load(parent.path)}
              />
            )}
            <div className="hs-file-list-spacer" style={{ height: span.from * rowHeight }} />
            {entries.slice(span.from, span.to).map((entry) => (
              <TreeRow
                key={entry.name}
                icon={
                  entry.dir ? (
                    <FolderGlyph className="hs-panel-dim-icon" size={13} />
                  ) : (
                    <DocGlyph size={13} style={{ color: 'var(--mut)' }} />
                  )
                }
                name={entry.name}
                onClick={() => {
                  const path = joinPath(listing!.path, entry.name);
                  if (entry.dir) void load(path);
                  else void show(path);
                }}
              />
            ))}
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
