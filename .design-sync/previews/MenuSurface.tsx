import { GearGlyph, MDivider, MenuSurface, MItem, PencilGlyph, TrashGlyph } from '@hearthscale/ui';

// Anchors come from `anchorFrom` on a live click; the previews pin one.

const stage: React.CSSProperties = {
  position: 'relative',
  width: 320,
  height: 200,
  borderRadius: 12,
  overflow: 'hidden',
  background:
    'radial-gradient(220px 160px at 20% 10%, rgba(94,150,196,.25), transparent 70%), radial-gradient(240px 200px at 85% 90%, rgba(255,157,46,.18), transparent 70%), var(--win)',
  border: '1px solid var(--winb)',
};

const anchor = { key: 'demo', left: 18, top: 16, right: 18, bottom: 16, closing: false };

/** The heavy frost over a lit backdrop, carrying typical rows. */
export function OverBackdrop() {
  return (
    <div className="hs-shell" style={stage}>
      <MenuSurface anchor={anchor} onDismiss={() => {}}>
        <MItem icon={<PencilGlyph size={14} />} label="Rename" />
        <MItem icon={<GearGlyph size={14} />} label="Settings" />
        <MDivider />
        <MItem icon={<TrashGlyph size={14} />} label="Delete" danger />
      </MenuSurface>
    </div>
  );
}

/** Right-aligned, as the title-bar menus open. */
export function AlignedRight() {
  return (
    <div className="hs-shell" style={stage}>
      <MenuSurface anchor={anchor} align="right" minWidth={150} onDismiss={() => {}}>
        <MItem label="Check for updates" />
        <MItem label="About Hearthscale" />
      </MenuSurface>
    </div>
  );
}
