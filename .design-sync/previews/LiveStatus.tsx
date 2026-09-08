import { BrainGlyph, LiveStatus, SearchGlyph, TerminalGlyph } from '@hearthscale/ui';

// The transcript's live line while a turn runs: a mark, a phrase with its subject, and a sweep
// that moves over the words without moving the words. `meta` sits outside the sweep, so a ticking
// clock never disturbs the phrase.

const stage: React.CSSProperties = {
  width: 440,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** The three shapes a running turn takes. */
export function Running() {
  return (
    <div className="hs-shell" style={stage}>
      <LiveStatus icon={<BrainGlyph size={16} />} label="Thinking" meta="4s" />
      <LiveStatus icon={<SearchGlyph size={16} />} label="Searching the web for “corner-shape”" />
      <LiveStatus icon={<TerminalGlyph size={16} />} label="Running pnpm build" meta="1m 12s" />
    </div>
  );
}

/** Without a mark, which is how a phrase that names no tool reads. */
export function NoMark() {
  return (
    <div className="hs-shell" style={stage}>
      <LiveStatus label="Working" meta="12s" />
    </div>
  );
}

/** Failed: the phrase takes the failure colour and the sweep stops. */
export function Failed() {
  return (
    <div className="hs-shell" style={stage}>
      <LiveStatus icon={<TerminalGlyph size={16} />} label="pnpm build exited 1" meta="8s" failed />
    </div>
  );
}
