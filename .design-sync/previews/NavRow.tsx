import { MarketGlyph, NavRow, UiIcon } from '@hearthscale/ui';

// One row of the settings nav: a mark, a name, and a plate while it is the page on screen.

const stage: React.CSSProperties = {
  width: 220,
  padding: '10px 8px',
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** The selected row against its neighbours. */
export function Selected() {
  return (
    <div className="hs-shell" style={stage}>
      <NavRow icon={<UiIcon name="general" size={14} />} name="General" selected={false} onClick={() => {}} />
      <NavRow icon={<UiIcon name="appearance" size={14} />} name="Appearance" selected onClick={() => {}} />
      <NavRow icon={<UiIcon name="keybindings" size={14} />} name="Keybindings" selected={false} onClick={() => {}} />
    </div>
  );
}

/** An app's own row: the same shape, with the app's mark in place of a role's. */
export function AnApp() {
  return (
    <div className="hs-shell" style={stage}>
      <NavRow icon={<UiIcon name="app" size={14} />} name="Ash" selected={false} onClick={() => {}} />
      <NavRow icon={<UiIcon name="headless" size={14} />} name="Schedules" selected={false} onClick={() => {}} />
      <NavRow icon={<MarketGlyph size={14} />} name="Marketplace" selected={false} onClick={() => {}} />
    </div>
  );
}
