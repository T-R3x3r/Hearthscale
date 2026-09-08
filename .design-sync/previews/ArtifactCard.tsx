import { ArtifactCard } from '@hearthscale/ui';

// A file the agent wrote, as a card in the transcript. The mark comes from what the file holds;
// the whole card is the click that opens it. The path is the identity, so a rewrite of the same
// path draws the same card rather than a second one.

const stage: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 8,
  width: 420,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** One card per kind, which is the whole of the mark vocabulary. */
export function Kinds() {
  return (
    <div className="hs-shell" style={stage}>
      <ArtifactCard kind="doc" name="release-notes.md" size={4820} onClick={() => {}} />
      <ArtifactCard kind="table" name="sales-2026.csv" size={24576} onClick={() => {}} />
      <ArtifactCard kind="diagram" name="boot-sequence.mmd" size={1840} onClick={() => {}} />
      <ArtifactCard kind="chart" name="latency.vl.json" size={3072} onClick={() => {}} />
      <ArtifactCard kind="image" name="frame.png" size={2411724} onClick={() => {}} />
    </div>
  );
}

/** A file not yet measured, and one whose name is longer than the card. */
export function EdgeCases() {
  return (
    <div className="hs-shell" style={stage}>
      <ArtifactCard kind="doc" name="draft.md" onClick={() => {}} />
      <ArtifactCard
        kind="table"
        name="quarterly-financial-summary-with-appendices-and-notes-final-v7.csv"
        title={'C:\\Users\\simon\\artifacts\\quarterly-financial-summary-final-v7.csv'}
        size={198432}
        onClick={() => {}}
      />
    </div>
  );
}
