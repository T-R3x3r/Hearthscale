import { DocGlyph, FileChip } from '@hearthscale/ui';

// An attached file in the composer and in a sent prompt.

const stage: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 5,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
};

const picture = (w: number, h: number) => (
  <img
    alt=""
    width={14}
    height={14}
    style={{ objectFit: 'cover', borderRadius: 3, flex: 'none' }}
    src={`data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#3b82f6"/><circle cx="${w * 0.7}" cy="${h * 0.3}" r="${h * 0.15}" fill="#fde68a"/></svg>`,
    )}`}
  />
);

/** The composer's chip: the mark, the name, and the dismiss. */
export function WithRemove() {
  return (
    <div className="hs-shell" style={stage}>
      <FileChip mark={<DocGlyph size={13} />} name="report.pdf" title="C:\\Users\\me\\report.pdf" onRemove={() => {}} />
    </div>
  );
}

/** The transcript's chip: the same, with nothing to press. */
export function ReadOnly() {
  return (
    <div className="hs-shell" style={stage}>
      <FileChip mark={<DocGlyph size={13} />} name="report.pdf" title="C:\\Users\\me\\report.pdf" />
    </div>
  );
}

/** A long name ellipsises inside the chip's width. */
export function LongName() {
  return (
    <div className="hs-shell" style={stage}>
      <FileChip
        mark={<DocGlyph size={13} />}
        name="quarterly-financial-summary-with-appendices-and-notes-final-v7.xlsx"
        onRemove={() => {}}
      />
    </div>
  );
}

/** A picture draws its own thumbnail as the mark. */
export function Image() {
  return (
    <div className="hs-shell" style={stage}>
      <FileChip mark={picture(64, 64)} name="screenshot.png" onRemove={() => {}} />
    </div>
  );
}

/** A wide picture is cropped square, not squashed. */
export function WideImage() {
  return (
    <div className="hs-shell" style={stage}>
      <FileChip mark={picture(128, 48)} name="panorama.jpg" onRemove={() => {}} />
    </div>
  );
}
