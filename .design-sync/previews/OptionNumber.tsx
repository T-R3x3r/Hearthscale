import { OptionNumber } from '@hearthscale/ui';

// The 20px mono chip that numbers an option — shared by the question card's
// list and the composer, so "type your own" reads as the next option.

const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10 };
const caption: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 9.5,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--fg3)',
  marginRight: 6,
};

/** The chips, counting: an answer list's worth of numbers. */
export function Chips() {
  return (
    <div style={row}>
      <span style={caption}>options</span>
      <OptionNumber>1</OptionNumber>
      <OptionNumber>2</OptionNumber>
      <OptionNumber>3</OptionNumber>
      <OptionNumber>4</OptionNumber>
    </div>
  );
}

/** In context: numbering an answer the way the question card lays one out. */
export function InAnOptionRow() {
  return (
    <div style={{ width: 420, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 10 }}>
        <OptionNumber>1</OptionNumber>
        <span style={{ flex: 1, fontSize: 14, color: 'var(--fg)' }}>
          Summarize each PDF into one paragraph
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 10 }}>
        <OptionNumber>2</OptionNumber>
        <span style={{ flex: 1, fontSize: 14, color: 'var(--fg)' }}>
          One combined summary for the whole folder
        </span>
      </div>
    </div>
  );
}
