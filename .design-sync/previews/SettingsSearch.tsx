import { SettingsSearch } from '@hearthscale/ui';

// The settings surface's search field: the shell's address-field recipe, whose placeholder sits
// centred beside its mark and slides left when the field takes focus or holds text.

const stage: React.CSSProperties = {
  width: 360,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** Empty: the placeholder rides centred. */
export function Empty() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsSearch value="" placeholder="Search settings" onChange={() => {}} />
    </div>
  );
}

/** Holding a query, which is what moves the placeholder out of the way. */
export function WithQuery() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsSearch value="theme" placeholder="Search settings" onChange={() => {}} />
    </div>
  );
}

/** Sized by its caller: the field takes whatever width the header gives it. */
export function Narrow() {
  return (
    <div className="hs-shell" style={stage}>
      <div style={{ width: 160 }}>
        <SettingsSearch value="" placeholder="Search" onChange={() => {}} />
      </div>
    </div>
  );
}
