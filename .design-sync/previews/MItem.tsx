import { useState } from 'react';
import {
  CloudGlyph,
  LaptopGlyph,
  MenuSurface,
  MItem,
  PencilGlyph,
  TrashGlyph,
} from '@hearthscale/ui';

const stage: React.CSSProperties = {
  position: 'relative',
  width: 320,
  height: 230,
  borderRadius: 12,
  overflow: 'hidden',
  background:
    'radial-gradient(240px 180px at 15% 15%, rgba(94,150,196,.22), transparent 70%), var(--win)',
  border: '1px solid var(--winb)',
};

/** Every row shape: plain, glyph, sub-line, chip, checked, selected, danger. */
export function AllKinds() {
  const [element, setElement] = useState<HTMLSpanElement | null>(null);
  return (
    <div className="hs-shell" style={stage}>
      <span ref={setElement} style={{ position: 'absolute', left: 18, right: 18, top: 10 }} />
      {element && (
        <MenuSurface
          anchor={{ key: 'demo', element, closing: false }}
          minWidth={220}
          onDismiss={() => {}}
        >
          <MItem icon={<PencilGlyph size={14} />} label="Rename" />
          <MItem
            icon={<LaptopGlyph size={14} />}
            label="Device model"
            sub="qwen3-4b · this device"
          />
          <MItem icon={<CloudGlyph size={14} />} label="Cloud model" chip="API key" />
          <MItem label="Current pick" checked />
          <MItem label="Hovered look, held" selected />
          <MItem icon={<TrashGlyph size={14} />} label="Delete" danger />
        </MenuSurface>
      )}
    </div>
  );
}
