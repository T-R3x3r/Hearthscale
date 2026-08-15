import { TimelineCollapseStrip, TimelineEntry, ToolChip } from '@hearthscale/ui';

// The invisible 26px hit strip down the left of an expanded timeline. It
// overlays the rail and nodes — the same place the stub sits — so the gesture
// that opened the work closes it again. It draws nothing of its own; the rail
// underneath is what the reader sees.

const title: React.CSSProperties = { color: 'var(--fg)', fontSize: 13.5, lineHeight: '20px' };
const meta: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 9.5,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--fg3)',
  marginTop: 2,
};
const chipRow: React.CSSProperties = { display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' };

/** As composed in the transcript: the strip stretches the full height of the
 *  expanded work, covering the rail's 26px column. */
export function OverExpandedWork() {
  return (
    <div style={{ width: 520, position: 'relative', transform: 'translateZ(0)' }}>
      <TimelineCollapseStrip onClick={() => {}} />
      <TimelineEntry>
        <div style={title}>Read the customer export</div>
        <div style={meta}>Done</div>
        <div style={chipRow}>
          <ToolChip name="files" verb="read" />
        </div>
      </TimelineEntry>
      <TimelineEntry last>
        <div style={title}>Deduplicated 214 contact rows</div>
        <div style={meta}>Done</div>
        <div style={chipRow}>
          <ToolChip name="files" verb="write" />
        </div>
      </TimelineEntry>
    </div>
  );
}

/** Over a live turn: the strip is present the whole time the work is open,
 *  not only once the run finishes. */
export function OverLiveTurn() {
  return (
    <div style={{ width: 520, position: 'relative', transform: 'translateZ(0)' }}>
      <TimelineCollapseStrip onClick={() => {}} />
      <TimelineEntry>
        <div style={title}>Fetched the crash log</div>
        <div style={meta}>Done</div>
        <div style={chipRow}>
          <ToolChip name="files" verb="read" />
        </div>
      </TimelineEntry>
      <TimelineEntry tone="active" last>
        <div style={title}>Bisecting the failing commit</div>
        <div style={meta}>Running</div>
        <div style={chipRow}>
          <ToolChip name="shell" verb="run" />
        </div>
      </TimelineEntry>
    </div>
  );
}
