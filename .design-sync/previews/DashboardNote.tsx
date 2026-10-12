import { DashboardNote } from '@hearthscale/ui';

// A sentence of a dashboard page in the muted ink: why the page shows no figures.

/** Why a page has nothing to show. */
export function Reason() {
  return (
    <div className="hs-shell" style={{ width: 520, padding: 16 }}>
      <DashboardNote>
        The api reads no usage data from PostHog until POSTHOG_PERSONAL_API_KEY is set.
      </DashboardNote>
    </div>
  );
}
