import { BackGlyph, NavRailItem, UiIcon } from '@hearthscale/ui';

// One press of the collapsed settings nav: a mark alone, a plate while it is the page on screen, and its name beside it on hover.

const stage: React.CSSProperties = {
  width: 60,
  padding: '10px 0',
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 4,
};

/** The selected page against its neighbours, and Back at the foot. */
export function Rail() {
  return (
    <div className="hs-shell" style={stage}>
      <NavRailItem icon={<UiIcon name="general" />} name="General" onClick={() => {}} />
      <NavRailItem icon={<UiIcon name="appearance" />} name="Appearance" selected onClick={() => {}} />
      <NavRailItem icon={<UiIcon name="keybindings" />} name="Keybindings" onClick={() => {}} />
      <NavRailItem back icon={<BackGlyph size={16} />} name="Back" onClick={() => {}} />
    </div>
  );
}
