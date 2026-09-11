import { ThreadMark } from '@hearthscale/ui';

// A thin line across the transcript with a caption in it: the fork line at the top of a forked
// session, and the fold line above the first turn a compaction kept.

const stage: React.CSSProperties = {
  width: 440,
  display: 'flex',
  flexDirection: 'column',
  gap: 18,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** The two captions a transcript draws. */
export function Captions() {
  return (
    <div className="hs-shell" style={stage}>
      <ThreadMark>
        Forked from{' '}
        <span className="hs-hovink hs-inkmut" style={{ cursor: 'pointer' }}>
          Sprint planning
        </span>
      </ThreadMark>
      <ThreadMark>Compacted from here</ThreadMark>
    </div>
  );
}
