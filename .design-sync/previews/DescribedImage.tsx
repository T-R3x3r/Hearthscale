import { DescribedImage } from '@hearthscale/ui';

// A picture the user attached, with what the model actually read behind a disclosure. The picture
// stays as it was attached; the description is another model's view of it, named and openable,
// because a reply shaped by words the reader never saw is a reply they cannot judge.

const stage: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'flex-end',
  width: 460,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

const picture = (
  <img
    alt=""
    width={180}
    height={110}
    style={{ borderRadius: 'var(--r-row)', display: 'block' }}
    src={`data:image/svg+xml,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="220"><rect width="360" height="220" fill="#1f2937"/><rect x="24" y="150" width="60" height="46" fill="#f59e0b"/><rect x="104" y="110" width="60" height="86" fill="#f59e0b"/><rect x="184" y="70" width="60" height="126" fill="#f59e0b"/><rect x="264" y="128" width="60" height="68" fill="#f59e0b"/></svg>',
    )}`}
  />
);

/** Described, collapsed. Click the line to read what the model was given. */
export function Described() {
  return (
    <div className="hs-shell" style={stage}>
      <DescribedImage
        picture={picture}
        name="turns-per-day.png"
        text={
          'A bar chart on a dark background with four amber bars of rising then falling height. No axis labels are legible.'
        }
        model="Qwen2.5-VL 7B"
        onReprocess={() => {}}
        busy={false}
      />
    </div>
  );
}

/** No description, and the reason in its place. */
export function NoDescription() {
  return (
    <div className="hs-shell" style={stage}>
      <DescribedImage
        picture={picture}
        name="turns-per-day.png"
        text={null}
        model={null}
        gap="no vision model is installed"
        onReprocess={() => {}}
        busy={false}
      />
    </div>
  );
}

/** A model that sees the picture itself: there is nothing to disclose, so the row is the picture
 *  alone. */
export function SeenDirectly() {
  return (
    <div className="hs-shell" style={stage}>
      <DescribedImage
        picture={picture}
        name="turns-per-day.png"
        text={null}
        model={null}
        onReprocess={() => {}}
        busy={false}
      />
    </div>
  );
}
