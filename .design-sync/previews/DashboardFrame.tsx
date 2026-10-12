import {
  BrainGlyph,
  ChartGlyph,
  DashboardFrame,
  DashboardNote,
  Figures,
  GlobeGlyph,
  LaptopGlyph,
} from '@hearthscale/ui';

// A dashboard's page: the floating glass bar with the lockup and the links, the page on screen on
// a glass plate with its mark in gold, and the page's title over what it shows.

const PAGES = [
  { href: '/', name: 'Overview', icon: <ChartGlyph size={14} /> },
  { href: '/installations', name: 'Installations', icon: <LaptopGlyph size={14} /> },
  { href: '/models', name: 'Models and hardware', icon: <BrainGlyph size={14} /> },
  { href: '/website', name: 'Website', icon: <GlobeGlyph size={14} /> },
];

/** A page with its figures. */
export function Page() {
  return (
    <div className="hs-shell" style={{ width: 900 }}>
      <DashboardFrame home="/" pages={PAGES} current="/" title="Overview">
        <Figures
          figures={[
            { label: 'Installations', value: '1,284' },
            { label: 'Active in 7 days', value: '806' },
          ]}
        />
      </DashboardFrame>
    </div>
  );
}

/** A page that says one thing, with no links. */
export function Refusal() {
  return (
    <div className="hs-shell" style={{ width: 900 }}>
      <DashboardFrame home="/" pages={[]} title="Not for this account" centered>
        <DashboardNote>This page is for the people who run Hearthscale.</DashboardNote>
      </DashboardFrame>
    </div>
  );
}
