import { useState } from 'react';
import type { PerformanceReport, ReportsState } from '@hearthscale/contract';
import { CodeBlock } from './CodeBlock.js';
import { Modal } from './Modal.js';
import {
  InfoRow,
  SettingsButton,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  ToggleRow,
} from './settings.js';

/** A report's week in words: "28 September". */
function weekWords(report: PerformanceReport): string {
  return new Date(`${report.week}T00:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

/**
 * The performance reports of one Server as a settings section: the switch
 * that shares them, and the report it sends next and the ones it sent,
 * each shown exactly as it leaves. `reports` is null until it is read.
 * @category Settings
 */
export function PerformanceReports({
  reports,
  onShare,
  failure,
  first,
}: {
  reports: ReportsState | null;
  onShare: (on: boolean) => void;
  failure?: string | null;
  /** The section opens its page. */
  first?: boolean;
}) {
  const [shown, setShown] = useState<'next' | 'sent' | null>(null);
  const next = reports?.next ?? null;
  const sent = reports?.sent ?? [];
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
            <CodeBlock language="json" code={JSON.stringify(next, null, 2)} />
          </div>
        </Modal>
      )}
      {shown === 'sent' && (
        <Modal title="Sent reports" onClose={() => setShown(null)} width={640}>
          <div className="hs-report-body">
            {sent.map((report) => (
              <CodeBlock
                key={report.nonce}
                language={`week of ${report.week}`}
                code={JSON.stringify(report, null, 2)}
              />
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
