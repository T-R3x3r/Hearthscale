import { SegmentedControl, MonoLabel } from '@hearthscale/ui';

const APPEARANCE = [
  { label: 'System', value: 'system' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
];

/** The appearance picker, with the product's default selected. */
export function Appearance() {
  return (
    <div style={{ maxWidth: 420 }}>
      <div style={{ marginBottom: 10 }}>
        <MonoLabel>Appearance</MonoLabel>
      </div>
      <SegmentedControl options={APPEARANCE} value="system" onChange={() => {}} />
    </div>
  );
}

/** A later segment selected — the gold border and check follow the choice. */
export function SecondSelected() {
  return (
    <div style={{ maxWidth: 420 }}>
      <SegmentedControl options={APPEARANCE} value="dark" onChange={() => {}} />
    </div>
  );
}

/** Two options is the floor; four is the ceiling before it should become a list. */
export function TwoOptions() {
  return (
    <div style={{ maxWidth: 300 }}>
      <SegmentedControl
        options={[
          { label: 'Fastest', value: 'fast' },
          { label: 'Highest quality', value: 'quality' },
        ]}
        value="quality"
        onChange={() => {}}
      />
    </div>
  );
}
