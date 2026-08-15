import { useEffect, useState } from 'react';
import { PageTitle } from '@hearthscale/ui';
import { getAdminOverview, type AdminOverview } from '../api.ts';
import { BarChart, ErrorNote, SectionMessage, StatGrid, StatTile } from './parts.tsx';

/** Counts, the last seven days, and a 30-day column chart of chat volume. */
export function OverviewSection() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getAdminOverview().then((result) => {
      if (result.ok) setData(result.data);
      else setError(result.error);
    });
  }, []);

  const heading = (
    <PageTitle lead="Accounts, paired devices and usage across this deployment.">
      Overview
    </PageTitle>
  );

  if (error) {
    return (
      <>
        {heading}
        <ErrorNote>{error}</ErrorNote>
      </>
    );
  }
  if (!data) {
    return (
      <>
        {heading}
        <SectionMessage>Loading…</SectionMessage>
      </>
    );
  }

  const { totals, lastSevenDays, daily } = data;

  return (
    <>
      {heading}
      <div className="flex flex-col gap-3">
        <StatGrid>
          <StatTile
            label="Accounts"
            value={totals.users}
            note={`${totals.admins} admin${totals.admins === 1 ? '' : 's'} · +${lastSevenDays.users} this week`}
          />
          <StatTile
            label="Devices"
            value={totals.devices}
            note={`${totals.devicesOnline} online · ${totals.devicesRevoked} unpaired`}
          />
          <StatTile
            label="Conversations"
            value={totals.conversations}
            note={`+${lastSevenDays.conversations} this week`}
          />
          <StatTile
            label="Messages"
            value={totals.messages}
            note={`+${lastSevenDays.messages} this week`}
          />
        </StatGrid>

        <BarChart
          label="Messages per day"
          data={daily.map((point) => ({ day: point.day, value: point.messages }))}
        />
        <div className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
          <BarChart
            label="Conversations started"
            data={daily.map((point) => ({ day: point.day, value: point.conversations }))}
          />
          <BarChart
            label="Accounts created"
            data={daily.map((point) => ({ day: point.day, value: point.users }))}
          />
        </div>

        <StatGrid>
          <StatTile
            label="Live sessions"
            value={totals.activeSessions}
            note="Unexpired browser sessions"
          />
        </StatGrid>
      </div>
    </>
  );
}
