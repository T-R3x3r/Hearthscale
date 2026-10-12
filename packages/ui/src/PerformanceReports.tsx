import { Fragment, useState } from 'react';
import type {
  PerformanceReport,
  ReportJobs,
  ReportModel,
  TelemetryState,
} from '@hearthscale/contract';
import { CodeBlock } from './CodeBlock.js';
import { Modal } from './Modal.js';
import {
  FactRow,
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

const SYSTEMS: Record<string, string> = { windows: 'Windows', macos: 'macOS', linux: 'Linux' };

const JOB_WORDS: Record<ReportJobs['kind'], string> = {
  image: 'Pictures',
  music: 'Music',
  speech: 'Speech',
  transcription: 'Transcriptions',
};

/** A count and its noun: "1 time", "3 times". */
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Mebibytes as gigabytes, to one decimal. */
const gigabytes = (mib: number) => `${(mib / 1024).toFixed(1)} GB`;

/** A model's name as a report names it, without the place it came from. */
function modelWords(model: string): string {
  if (model === 'custom') return 'A model you added';
  const at = model.indexOf(':');
  return at === -1 ? model : model.slice(at + 1);
}

/** What one model did in the week, a line for each thing the report
 *  holds of it. */
function modelLines(m: ReportModel): string[] {
  const lines = [
    [
      `${m.sizeGb} GB`,
      m.params !== undefined && `${(m.params / 1e9).toFixed(1)} billion parameters`,
      [m.format, m.quantization].filter(Boolean).join(' '),
    ]
      .filter(Boolean)
      .join(', '),
    `Ran on ${m.build}`,
  ];
  const { loads, answers } = m;
  if (loads) {
    lines.push(
      [
        `Loaded ${count(loads.ok, 'time')}`,
        loads.seconds !== undefined && `in about ${loads.seconds} s`,
        loads.failed > 0 && `${loads.failed} failed`,
      ]
        .filter(Boolean)
        .join(', '),
    );
    const held = [
      loads.context !== undefined && `room for ${loads.context} tokens`,
      loads.deviceMib !== undefined && `${gigabytes(loads.deviceMib)} of graphics memory`,
      loads.hostMib !== undefined && `${gigabytes(loads.hostMib)} of system memory`,
    ].filter(Boolean);
    if (held.length > 0) lines.push(`Held ${held.join(', ')}`);
  }
  if (answers?.answerPerSecond !== undefined || answers?.promptPerSecond !== undefined) {
    lines.push(
      [
        answers.answerPerSecond !== undefined && `Wrote ${answers.answerPerSecond} tokens a second`,
        answers.promptPerSecond !== undefined && `read ${answers.promptPerSecond} a second`,
      ]
        .filter(Boolean)
        .join(', '),
    );
  }
  for (const job of m.jobs ?? []) {
    lines.push(
      [
        `${JOB_WORDS[job.kind]}: ${job.ok} made`,
        job.seconds !== undefined && `about ${job.seconds} s each`,
        job.failed > 0 && `${job.failed} failed`,
      ]
        .filter(Boolean)
        .join(', '),
    );
  }
  return lines;
}

/** Lines as one fact's value. */
function Lines({ lines }: { lines: string[] }) {
  return (
    <span className="hs-fact-lines">
      {lines.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </span>
  );
}

/** One report in words, every fact it holds, and on a press the exact
 *  text that is sent. */
function ReportWords({ report }: { report: PerformanceReport }) {
  const [exact, setExact] = useState(false);
  const { system } = report;
  return (
    <>
      <SettingsCard>
        <FactRow
          label="Computer"
          value={[system.osVersion ?? SYSTEMS[system.os] ?? system.os, system.arch].join(', ')}
        />
        <FactRow
          label="Processor"
          value={[system.cpu, count(system.threads, 'thread')].filter(Boolean).join(', ')}
        />
        <FactRow label="Memory" value={`${system.memoryGb} GB`} />
        <FactRow
          label="Graphics"
          value={
            <Lines
              lines={
                system.devices.length === 0
                  ? ['None']
                  : system.devices.map((d) =>
                      [
                        d.name,
                        d.unified
                          ? `${d.memoryGb} GB shared with the processor`
                          : `${d.memoryGb} GB`,
                        d.driver && `driver ${d.driver}`,
                      ]
                        .filter(Boolean)
                        .join(', '),
                    )
              }
            />
          }
        />
        <FactRow label="Server" value={`Version ${report.server}`} />
        {report.models.map((m) => (
          <FactRow
            key={`${m.model} ${m.build}`}
            label="Model"
            value={<Lines lines={[modelWords(m.model), ...modelLines(m)]} />}
          />
        ))}
      </SettingsCard>
      <div className="hs-report-exact">
        <SettingsButton
          label={exact ? 'Hide the details' : 'Show the details'}
          onClick={() => setExact((e) => !e)}
        />
        {exact && <CodeBlock language="json" code={JSON.stringify(report, null, 2)} />}
      </div>
    </>
  );
}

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
