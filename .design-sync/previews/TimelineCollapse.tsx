import { TimelineCollapse, TimelineEntry, ToolChip } from '@hearthscale/ui';

// The timeline's height-animated container: 340ms in, content fading slightly
// faster than it shrinks. Open here, so the work inside is visible.

const stage: React.CSSProperties = { width: 520 };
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

/** Open, holding a finished run's rail — the state a reader expands into. */
export function OpenWithWork() {
  return (
    <div style={stage}>
      <TimelineCollapse open={true}>
        <div>
          <TimelineEntry>
            <div style={title}>Read invoices/2026-Q2.csv</div>
            <div style={meta}>Done</div>
            <div style={chipRow}>
              <ToolChip name="files" verb="read" />
            </div>
          </TimelineEntry>
          <TimelineEntry last>
            <div style={title}>Wrote the reconciliation summary</div>
            <div style={meta}>Done</div>
            <div style={chipRow}>
              <ToolChip name="files" verb="write" />
            </div>
          </TimelineEntry>
        </div>
      </TimelineCollapse>
    </div>
  );
}

/** Open while the turn still runs — height is `auto`, so a growing entry
 *  never gets clipped. */
export function OpenLiveTurn() {
  return (
    <div style={stage}>
      <TimelineCollapse open={true}>
        <div>
          <TimelineEntry>
            <div style={title}>Wrote a plan</div>
            <div style={meta}>3 steps</div>
          </TimelineEntry>
          <TimelineEntry tone="active" last>
            <div style={title}>Converting the manuscript to EPUB</div>
            <div style={meta}>Running</div>
            <div style={chipRow}>
              <ToolChip name="shell" verb="run" />
            </div>
          </TimelineEntry>
        </div>
      </TimelineCollapse>
    </div>
  );
}
