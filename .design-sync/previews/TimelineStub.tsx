import { TimelineStub } from '@hearthscale/ui';

// What a finished timeline collapses to: rail and node, nothing else.
// Clicking the 26px strip brings the work back.

const caption: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 9.5,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--fg3)',
  // Clears the rail segment that runs 13px past the stub's own box.
  marginTop: 18,
  paddingLeft: 34,
};
const answer: React.CSSProperties = {
  color: 'var(--fg)',
  fontSize: 13.5,
  lineHeight: '20px',
  paddingLeft: 34,
};

/** The stub on its own: one node, a short rail below it. */
export function Collapsed() {
  return (
    <div style={{ width: 520, position: 'relative', transform: 'translateZ(0)', height: 72 }}>
      <TimelineStub onClick={() => {}} />
      <div style={caption}>collapsed work — click to reopen</div>
    </div>
  );
}

/** As it sits in a transcript: the answer follows the stub with no margin,
 *  and the stub's rail runs down to meet it. */
export function BeforeAnswer() {
  return (
    <div style={{ width: 520, position: 'relative', transform: 'translateZ(0)', height: 96 }}>
      <TimelineStub onClick={() => {}} />
      <div style={answer}>
        The report is done. Revenue grew 12% quarter over quarter, and the full breakdown is in
        report.pdf next to the spreadsheet.
      </div>
    </div>
  );
}
