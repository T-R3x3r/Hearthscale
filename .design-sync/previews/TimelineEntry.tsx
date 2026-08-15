import { TimelineEntry, ToolChip } from '@hearthscale/ui';

// One step of agent work on the vertical rail: a hairline down the left, a 9px
// tone node at the entry's first line, and the content inset past both.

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
const failure: React.CSSProperties = { color: 'var(--fg2)', fontSize: 12.5, marginTop: 4 };

/** A finished run: neutral steps down the rail, the last entry ends the line. */
export function Rail() {
  return (
    <div style={stage}>
      <TimelineEntry>
        <div style={title}>Read the quarterly spreadsheet</div>
        <div style={meta}>Done</div>
        <div style={chipRow}>
          <ToolChip name="files" verb="read" />
          <ToolChip name="excel" verb="read" />
        </div>
      </TimelineEntry>
      <TimelineEntry>
        <div style={title}>Wrote a plan</div>
        <div style={meta}>4 steps</div>
      </TimelineEntry>
      <TimelineEntry last>
        <div style={title}>Produced report.pdf</div>
        <div style={meta}>Done</div>
        <div style={chipRow}>
          <ToolChip name="files" verb="write" />
          <ToolChip name="shell" verb="run" />
        </div>
      </TimelineEntry>
    </div>
  );
}

/** A live turn: the gold node marks the step happening now. */
export function Running() {
  return (
    <div style={stage}>
      <TimelineEntry>
        <div style={title}>Searched the release notes</div>
        <div style={meta}>Done</div>
        <div style={chipRow}>
          <ToolChip name="exa" verb="search" />
        </div>
      </TimelineEntry>
      <TimelineEntry tone="active" last>
        <div style={title}>Running the migration script</div>
        <div style={meta}>Running</div>
        <div style={chipRow}>
          <ToolChip name="shell" verb="run" />
        </div>
      </TimelineEntry>
    </div>
  );
}

/** A failed step: the danger node, with the failure detail under the title. */
export function Failed() {
  return (
    <div style={stage}>
      <TimelineEntry>
        <div style={title}>Read deploy.yml</div>
        <div style={meta}>Done</div>
        <div style={chipRow}>
          <ToolChip name="files" verb="read" />
        </div>
      </TimelineEntry>
      <TimelineEntry tone="danger" last>
        <div style={title}>Pushed the release tag</div>
        <div style={meta}>Failed</div>
        <div style={failure}>remote rejected: tag v2.4.0 already exists</div>
        <div style={chipRow}>
          <ToolChip name="shell" verb="run" />
        </div>
      </TimelineEntry>
    </div>
  );
}
