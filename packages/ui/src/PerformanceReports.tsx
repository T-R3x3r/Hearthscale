import { Fragment, useState } from 'react';
import type { TelemetryState } from '@hearthscale/contract';
import { Modal } from './Modal.js';
import {
  InfoRow,
  SettingsButton,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  ToggleRow,
} from './settings.js';
import { ReportWords, weekWords } from './UsageData.js';

/**
 * The performance reports of one Server as a settings section: the switch
 * that shares them, and the report it sends next and the ones it sent,
 * each in words, with the exact text it sends behind a press.
 * `reports` is null until it is read.
 * @category Settings
 */
export function PerformanceReports({
  reports,
  onShare,
  failure,
  first,
}: {
  reports: TelemetryState | null;
  onShare: (on: boolean) => void;
  failure?: string | null;
  /** The section opens its page. */
  first?: boolean;
}) {
  const [shown, setShown] = useState<'next' | 'sent' | null>(null);
  const next = reports?.nextReport ?? null;
  const sent = reports?.sentReports ?? [];
  return (
    <>
      <SettingsSection first={first === true}>Performance reports</SettingsSection>
      <SettingsCard>
        <ToggleRow
          id="share-reports"
          title="Share performance reports"
          help="Once a week, this computer's hardware and how fast each model loaded and answered. Never your conversations, files or anything that names you."
          on={reports?.sharing ?? false}
          {...(reports && { onFlip: () => onShare(!reports.sharing) })}
        />
        <InfoRow
          id="next-report"
          title="Next report"
          value={<SettingsButton label="Read" disabled={!next} onClick={() => setShown('next')} />}
        />
        <InfoRow
          id="sent-reports"
          title="Sent reports"
          value={
            <SettingsButton
              label="Read"
              disabled={sent.length === 0}
              onClick={() => setShown('sent')}
            />
          }
        />
      </SettingsCard>
      {failure && <SettingsNote tone="bad">{failure}</SettingsNote>}
      {shown === 'next' && next && (
        <Modal
          title={`Next report, week of ${weekWords(next)}`}
          onClose={() => setShown(null)}
          width={640}
        >
          <div className="hs-report-body">
            <ReportWords report={next} />
          </div>
        </Modal>
      )}
      {shown === 'sent' && (
        <Modal title="Sent reports" onClose={() => setShown(null)} width={640}>
          <div className="hs-report-body">
            {sent.map((report) => (
              <Fragment key={report.nonce}>
                <SettingsSection>Week of {weekWords(report)}</SettingsSection>
                <ReportWords report={report} />
              </Fragment>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
