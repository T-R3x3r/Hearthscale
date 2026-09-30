/**
 * Privacy: the performance reports this Server sends while its person has
 * sharing on, readable here before and after they leave.
 */
import { useEffect, useState } from 'react';
import { PerformanceReports } from '@hearthscale/ui';
import type { ReportsState } from '@hearthscale/contract';
import { get, put } from '../daemon.ts';

export function PrivacyPage() {
  const [reports, setReports] = useState<ReportsState | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    get<ReportsState>('/local/reports')
      .then(setReports)
      .catch((e: unknown) => setFailure(String(e)));
  }, []);

  const share = async (on: boolean) => {
    setFailure(null);
    try {
      setReports(await put<ReportsState>('/local/reports/sharing', { on }));
    } catch (e) {
      setFailure(String(e));
    }
  };

  return (
    <PerformanceReports
      first
      reports={reports}
      onShare={(on) => void share(on)}
      failure={failure}
    />
  );
}
