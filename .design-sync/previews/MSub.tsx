import { useState } from 'react';
import { LaptopGlyph, MDivider, MenuSurface, MItem, MSub, PaletteGlyph } from '@hearthscale/ui';

const stage: React.CSSProperties = {
  position: 'relative',
  width: 460,
  height: 210,
  borderRadius: 12,
  overflow: 'hidden',
  background: 'var(--win)',
  border: '1px solid var(--winb)',
};

/** A submenu beside its siblings. */
export function InAMenu() {
  const [element, setElement] = useState<HTMLSpanElement | null>(null);
  return (
    <div className="hs-shell" style={stage}>
      <span ref={setElement} style={{ position: 'absolute', left: 18, right: 18, top: 10 }} />
      {element && (
        <MenuSurface
          anchor={{ key: 'demo', element, closing: false }}
          minWidth={200}
          onDismiss={() => {}}
        >
          <MItem icon={<LaptopGlyph size={14} />} label="This device" />
          <MDivider />
          <MSub icon={<PaletteGlyph size={14} />} label="Colour scheme">
            <MItem label="Light" />
            <MItem label="Dark" checked />
            <MItem label="System" />
          </MSub>
        </MenuSurface>
      )}
    </div>
  );
}

/** Several in one menu: each holds itself closed until the pointer is on it, so a stack of them
 *  reads as one list of topics. */
export function SeveralSubmenus() {
  const [element, setElement] = useState<HTMLSpanElement | null>(null);
  return (
    <div className="hs-shell" style={stage}>
      <span ref={setElement} style={{ position: 'absolute', left: 18, right: 18, top: 10 }} />
      {element && (
        <MenuSurface
          anchor={{ key: 'demo', element, closing: false }}
          minWidth={200}
          onDismiss={() => {}}
        >
          <MSub icon={<PaletteGlyph size={14} />} label="Colour scheme">
            <MItem label="Light" />
            <MItem label="Dark" checked />
            <MItem label="System" />
          </MSub>
          <MSub icon={<LaptopGlyph size={14} />} label="Model" minWidth={260}>
            <MItem label="Qwen3 4B" sub="this device · 2.4 GB" checked />
            <MItem label="Qwen3 30B" sub="this device · 17 GB" />
          </MSub>
        </MenuSurface>
      )}
    </div>
  );
}
