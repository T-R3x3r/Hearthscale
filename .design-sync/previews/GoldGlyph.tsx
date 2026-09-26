import { DownloadGlyph, GoldGlyph, progressGlyph, RestartGlyph } from '@hearthscale/ui';

// A glyph in the brand gold: the update marks of the title bar. The fade is the brand buttons'
// radial fill; the conic fade runs around a ring to the arrow head.

const stage: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 22,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
};

/** An update to download, one downloading, one waiting on a restart. */
export function UpdateMarks() {
  return (
    <div className="hs-shell" style={stage}>
      <GoldGlyph glyph={DownloadGlyph} size={20} />
      <GoldGlyph glyph={progressGlyph(3)} size={20} />
      <GoldGlyph glyph={RestartGlyph} variant="conic" size={20} />
    </div>
  );
}
