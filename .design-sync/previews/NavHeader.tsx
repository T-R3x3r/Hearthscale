import { NavHeader, NavRow, UiIcon } from '@hearthscale/ui';

// A group's label in the settings nav: its words alone, at the rows' own size, on the rows' text
// line. The space above it is what parts one group from the last; `first` drops it at the top.

const stage: React.CSSProperties = {
  width: 220,
  padding: '10px 8px',
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** Three groups in a row: the first without the space above, the rest with it. */
export function Groups() {
  return (
    <div className="hs-shell" style={stage}>
      <NavHeader first>General</NavHeader>
      <NavHeader>Integrations</NavHeader>
      <NavHeader>Apps</NavHeader>
    </div>
  );
}

/** Over the rows it heads, which is the only place it stands. */
export function OverItsRows() {
  return (
    <div className="hs-shell" style={stage}>
      <NavHeader first>General</NavHeader>
      <NavRow icon={<UiIcon name="general" size={14} />} name="General" selected onClick={() => {}} />
      <NavRow icon={<UiIcon name="appearance" size={14} />} name="Appearance" selected={false} onClick={() => {}} />
      <NavRow icon={<UiIcon name="permissions" size={14} />} name="Permissions" selected={false} onClick={() => {}} />
      <NavHeader>Integrations</NavHeader>
      <NavRow icon={<UiIcon name="connectors" size={14} />} name="Connectors" selected={false} onClick={() => {}} />
      <NavRow icon={<UiIcon name="skills" size={14} />} name="Skills" selected={false} onClick={() => {}} />
    </div>
  );
}
