import { UnknownPart } from '@hearthscale/ui';

// The transcript's renderer for a part no registered view claims: a collapsed row naming the kind
// and the app, with the raw JSON behind a disclosure. A part that fed the model context says so on
// its face and prints that context unfolded, because the transcript must show what the model saw.

const stage: React.CSSProperties = {
  width: 460,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** A part from an installed app, collapsed. Click the row to read the JSON. */
export function Collapsed() {
  return (
    <div className="hs-shell" style={stage}>
      <UnknownPart
        kind="ash.review"
        app="Ash"
        data={{ file: 'src/theme.css', hunks: 3, verdict: 'ok' }}
      />
    </div>
  );
}

/** A part that added context for the model: the words are shown whether or not the row is open. */
export function WithContext() {
  return (
    <div className="hs-shell" style={stage}>
      <UnknownPart
        kind="schedules.due"
        app="Schedules"
        data={{ id: 'sch_18f2', at: '2026-09-08T07:00:00Z' }}
        context={'The daily digest schedule fired at 07:00 and produced no output.'}
      />
    </div>
  );
}

/** A part whose app is unknown, which is the shape the host falls back to. */
export function NoApp() {
  return (
    <div className="hs-shell" style={stage}>
      <UnknownPart kind="x.legacy" data={{ note: 'written by a version that is no longer installed' }} />
    </div>
  );
}
