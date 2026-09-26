import { CopyGlyph, DotsGlyph, IconButton, PencilGlyph, RestartGlyph } from '@hearthscale/ui';

const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6 };

/** The transcript's action strip under a finished reply. */
export function TranscriptActions() {
  return (
    <div className="hs-shell" style={row}>
      <IconButton aria-label="Copy">
        <CopyGlyph size={15} />
      </IconButton>
      <IconButton aria-label="Regenerate">
        <RestartGlyph size={15} />
      </IconButton>
      <IconButton aria-label="Edit prompt">
        <PencilGlyph size={15} />
      </IconButton>
    </div>
  );
}

export function Sizes() {
  return (
    <div className="hs-shell" style={{ ...row, gap: 12 }}>
      <IconButton aria-label="More" size="sm">
        <DotsGlyph />
      </IconButton>
      <IconButton aria-label="Copy" size="md">
        <CopyGlyph size={15} />
      </IconButton>
      <IconButton aria-label="Edit" size="lg">
        <PencilGlyph size={17} />
      </IconButton>
    </div>
  );
}

export function Disabled() {
  return (
    <div className="hs-shell" style={row}>
      <IconButton aria-label="Regenerate" disabled>
        <RestartGlyph size={15} />
      </IconButton>
    </div>
  );
}
