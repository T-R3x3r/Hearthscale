import { NavHeader, NavRow, UiIcon } from '@hearthscale/ui';

// A section label in the settings nav. The mark is required: a group is named by its icon and its
// words together, so the rows under it read as one topic.

const stage: React.CSSProperties = {
  width: 220,
  padding: '10px 8px',
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** The three groups the settings nav opens with. */
export function Groups() {
  return (
    <div className="hs-shell" style={stage}>
      <NavHeader icon={<UiIcon name="general" size={14} />}>Client</NavHeader>
      <NavHeader icon={<UiIcon name="app" size={14} />}>Apps</NavHeader>
      <NavHeader icon={<UiIcon name="connectors" size={14} />}>Connectors</NavHeader>
    </div>
  );
}

/** Over the rows it heads, which is the only place it stands. */
export function OverItsRows() {
  return (
    <div className="hs-shell" style={stage}>
      <NavHeader icon={<UiIcon name="general" size={14} />}>Client</NavHeader>
      <NavRow icon={<UiIcon name="general" size={14} />} name="General" selected onClick={() => {}} />
      <NavRow icon={<UiIcon name="appearance" size={14} />} name="Appearance" selected={false} onClick={() => {}} />
      <NavRow icon={<UiIcon name="permissions" size={14} />} name="Permissions" selected={false} onClick={() => {}} />
    </div>
  );
}
