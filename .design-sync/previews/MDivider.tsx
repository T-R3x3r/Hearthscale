import { MDivider, MenuSurface, MItem } from '@hearthscale/ui';

const stage: React.CSSProperties = {
  position: 'relative',
  width: 300,
  height: 170,
  borderRadius: 12,
  overflow: 'hidden',
  background:
    'radial-gradient(220px 160px at 20% 10%, rgba(94,150,196,.2), transparent 70%), var(--win)',
  border: '1px solid var(--winb)',
};

const anchor = { key: 'demo', left: 18, top: 16, right: 18, bottom: 16, closing: false };

/** The hairline separating menu groups. */
export function BetweenGroups() {
  return (
    <div className="hs-shell" style={stage}>
      <MenuSurface anchor={anchor} minWidth={170} onDismiss={() => {}}>
        <MItem label="Rename" />
        <MItem label="Pin" />
        <MDivider />
        <MItem label="Delete" danger />
      </MenuSurface>
    </div>
  );
}
