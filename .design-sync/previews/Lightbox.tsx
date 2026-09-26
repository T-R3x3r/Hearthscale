import { Lightbox } from '@hearthscale/ui';

// Pictures over the window, one at a time: the picture as large as the window allows, the ones
// beside it a step away, its name and place in the set under it, and what the host can do with
// it. A click zooms to twice the size at the pointer; the wheel, a drag and the keys do the rest.

const frame: React.CSSProperties = {
  position: 'relative',
  width: 720,
  height: 460,
  overflow: 'hidden',
  transform: 'translateZ(0)',
};

const picture = (hue: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="${hue}"/><circle cx="320" cy="240" r="120" fill="#fff" opacity="0.6"/></svg>`,
  )}`;

/** A turn's two pictures, with Save and the system's own app. */
export function Gallery() {
  return (
    <div className="hs-shell" style={frame}>
      <Lightbox
        items={[
          { src: picture('#3a7d8c'), name: 'image.png', onSave: () => {}, onOpen: () => {} },
          { src: picture('#8c5a3a'), name: 'image-2.png', onSave: () => {}, onOpen: () => {} },
        ]}
        start={0}
        onClose={() => {}}
      />
    </div>
  );
}

/** A picture the person sent, with what a model read in it under the caption. */
export function WithNote() {
  return (
    <div className="hs-shell" style={frame}>
      <Lightbox
        items={[
          {
            src: picture('#4b5b8c'),
            name: 'receipt.jpg',
            note: 'A shop receipt: three items, a total of 18.40, paid by card.',
          },
        ]}
        start={0}
        onClose={() => {}}
      />
    </div>
  );
}
