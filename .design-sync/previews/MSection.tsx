import { useState } from 'react';
import { CloudGlyph, LaptopGlyph, MenuSurface, MItem, MSection } from '@hearthscale/ui';

const stage: React.CSSProperties = {
  position: 'relative',
  width: 320,
  height: 220,
  borderRadius: 12,
  overflow: 'hidden',
  background:
    'radial-gradient(240px 180px at 80% 15%, rgba(60,150,135,.2), transparent 70%), var(--win)',
  border: '1px solid var(--winb)',
};

/** Mono-caps group labels, as the model picker sections them. */
export function InAPicker() {
  const [element, setElement] = useState<HTMLSpanElement | null>(null);
  return (
    <div className="hs-shell" style={stage}>
      <span ref={setElement} style={{ position: 'absolute', left: 18, right: 18, top: 10 }} />
      {element && (
        <MenuSurface
          anchor={{ key: 'demo', element, closing: false }}
          minWidth={210}
          onDismiss={() => {}}
        >
          <MSection>THIS DEVICE</MSection>
          <MItem icon={<LaptopGlyph size={14} />} label="qwen3-4b" checked />
          <MSection>CLOUD</MSection>
          <MItem icon={<CloudGlyph size={14} />} label="claude-sonnet-5" chip="key" />
        </MenuSurface>
      )}
    </div>
  );
}
