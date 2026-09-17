import {
  IconButton,
  CopyGlyph,
  RetryGlyph,
  PencilGlyph,
  SideWideGlyph,
  SendGlyph,
  StopGlyph,
  DotsGlyph,
} from '@hearthscale/ui';

const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6 };

/** The transcript's action strip under a finished reply. */
export function TranscriptActions() {
  return (
    <div style={row}>
      <IconButton aria-label="Copy" title="Copy">
        <CopyGlyph size={15} />
      </IconButton>
      <IconButton aria-label="Regenerate" title="Regenerate">
        <RetryGlyph size={15} />
      </IconButton>
      <IconButton aria-label="Edit prompt" title="Edit prompt">
        <PencilGlyph size={15} />
      </IconButton>
    </div>
  );
}

export function Variants() {
  return (
    <div style={{ ...row, gap: 12 }}>
      <IconButton aria-label="Open sidebar" variant="ghost">
        <SideWideGlyph size={18} />
      </IconButton>
      <IconButton aria-label="Stop generation" size="lg" variant="bordered">
        <StopGlyph />
      </IconButton>
      <IconButton aria-label="Send message" size="lg" variant="gold">
        <SendGlyph size={17} />
      </IconButton>
    </div>
  );
}

export function Sizes() {
  return (
    <div style={{ ...row, gap: 12 }}>
      <IconButton aria-label="More" size="sm">
        <DotsGlyph />
      </IconButton>
      <IconButton aria-label="Copy" size="md">
        <CopyGlyph size={15} />
      </IconButton>
      <IconButton aria-label="Send message" size="lg" variant="gold">
        <SendGlyph size={17} />
      </IconButton>
    </div>
  );
}

export function Disabled() {
  return (
    <div style={row}>
      <IconButton aria-label="Regenerate" disabled>
        <RetryGlyph size={15} />
      </IconButton>
      <IconButton aria-label="Send message" size="lg" variant="gold" disabled>
        <SendGlyph size={17} />
      </IconButton>
    </div>
  );
}
