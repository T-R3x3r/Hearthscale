import { LaptopGlyph, MDivider, MenuSurface, MItem, MSub, PaletteGlyph } from '@hearthscale/ui';

// A menu row that opens a menu of its own to its right. It holds itself open while the pointer is
// over either surface. Hover the row to raise the child.

const stage: React.CSSProperties = {
  position: 'relative',
  width: 460,
  height: 210,
  borderRadius: 12,
  overflow: 'hidden',
  background: 'var(--win)',
  border: '1px solid var(--winb)',
};

const anchor = { key: 'demo', left: 18, top: 16, right: 18, bottom: 16, closing: false };

/** A submenu beside its siblings. */
export function InAMenu() {
  return (
    <div className="hs-shell" style={stage}>
      <MenuSurface anchor={anchor} minWidth={200} onDismiss={() => {}}>
        <MItem icon={<LaptopGlyph size={14} />} label="This device" />
        <MDivider />
        <MSub icon={<PaletteGlyph size={14} />} label="Colour scheme">
          <MItem label="Light" />
          <MItem label="Dark" checked />
          <MItem label="System" />
        </MSub>
      </MenuSurface>
    </div>
  );
}

/** Several in one menu: each holds itself closed until the pointer is on it, so a stack of them
 *  reads as one list of topics. */
export function SeveralSubmenus() {
  return (
    <div className="hs-shell" style={stage}>
      <MenuSurface anchor={anchor} minWidth={200} onDismiss={() => {}}>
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
    </div>
  );
}
