import type { ReactNode } from 'react';
import {
  ChartGlyph,
  DiagramGlyph,
  DocGlyph,
  ImageGlyph,
  TableGlyph,
  type GlyphProps,
} from './shell-icons.js';

/** What the file holds, which is what picks its mark. */
export type ArtifactKind = 'doc' | 'table' | 'diagram' | 'chart' | 'image';

const MARK: Record<ArtifactKind, (props: GlyphProps) => ReactNode> = {
  doc: DocGlyph,
  table: TableGlyph,
  diagram: DiagramGlyph,
  chart: ChartGlyph,
  image: ImageGlyph,
};

/** Bytes at the precision a person reads: whole units below a megabyte,
 *  one decimal above. */
function measure(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface ArtifactCardProps {
  kind: ArtifactKind;
  /** The file's own name, which is what identifies it here and on disc. */
  name: string;
  /** The native tooltip: the file's absolute path. */
  title?: string;
  /** Bytes on disc; absent while the file has not been measured. */
  size?: number;
  /** The whole card is the click: it opens the file. */
  onClick: () => void;
}

/**
 * A file the agent wrote, as a card in the transcript: its mark, its name,
 * its size, and a click that opens it.
 *
 * The path is the identity — a rewrite of the same path draws another card —
 * so the card holds no version of its own.
 * @category Chat
 */
export function ArtifactCard({ kind, name, title, size, onClick }: ArtifactCardProps) {
  const Mark = MARK[kind];
  return (
    <button
      type="button"
      className="hs-artifact-card hs-hovbox-ink"
      title={title}
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        width: 'fit-content',
        maxWidth: 340,
        marginTop: 6,
        padding: '8px 12px',
        borderRadius: 'var(--r-card)',
        border: 'var(--bw) solid var(--cardb)',
        background: 'var(--card)',
        fontFamily: 'var(--font-app)',
        color: 'var(--text)',
        textAlign: 'left',
        cursor: 'pointer',
      }}
    >
      <Mark size={15} style={{ color: 'var(--mut)' }} />
      <span
        style={{
          fontSize: 'var(--fs-row)',
          minWidth: 0,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {name}
      </span>
      {size !== undefined && (
        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)', flex: 'none' }}>
          {measure(size)}
        </span>
      )}
    </button>
  );
}
