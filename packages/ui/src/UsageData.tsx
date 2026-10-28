import { Fragment, useState } from 'react';
import type {
  PerformanceReport,
  ReportJobs,
  ReportModel,
  TelemetryEvent,
} from '@hearthscale/contract';
import { CodeBlock } from './CodeBlock.js';
import { Modal } from './Modal.js';
import {
  FactRow,
  SettingsActions,
  SettingsButton,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  SettingsTabs,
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
  separation: 'Separated stems',
  upscale: 'Upscaled pictures',
  diarization: 'Speaker diarizations',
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

/** One performance report in words, every fact it holds, and on a press
 *  the exact text that is sent. */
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

/** One program that sends usage data, as the dialog shows it. */
export interface UsageSender {
  /** Its name on the dialog's tab: "Hearthscale", "Server". */
  name: string;
  /** Its own switch. While it is off, the dialog says so in place of the
   *  sender's lists. */
  sharing: boolean;
  /** The events that wait to be sent, oldest first, as they will leave. */
  queue: TelemetryEvent[];
  /** The last events sent, newest first, as they left. */
  sent: TelemetryEvent[];
  /** A Server's weekly performance reports: the one it sends next, null
   *  while there is nothing to report, and the ones it sent, newest
   *  first. */
  reports?: { next: PerformanceReport | null; sent: PerformanceReport[] };
}

/** A list of events exactly as they leave, or a line that says there is
 *  none. */
function Events({ events, none }: { events: TelemetryEvent[]; none: string }) {
  return events.length === 0 ? (
    <SettingsNote>{none}</SettingsNote>
  ) : (
    <CodeBlock language="json" code={JSON.stringify(events, null, 2)} />
  );
}

/** What one sender sends: its events, and a Server's weekly reports; or,
 *  while its own switch is off, that it sends nothing. */
function SenderData({ sender }: { sender: UsageSender }) {
  const { reports } = sender;
  if (!sender.sharing) return <SettingsNote>Sharing is off.</SettingsNote>;
  return (
    <>
      <SettingsSection first>Waiting to be sent ({sender.queue.length})</SettingsSection>
      <Events events={sender.queue} none="Nothing is waiting." />
      <SettingsSection>Sent ({sender.sent.length})</SettingsSection>
      <Events events={sender.sent} none="Nothing was sent yet." />
      {reports && (
        <>
          <SettingsSection>
            {reports.next
              ? `Next weekly report, week of ${weekWords(reports.next)}`
              : 'Next weekly report'}
          </SettingsSection>
          {reports.next ? (
            <ReportWords report={reports.next} />
          ) : (
            <SettingsNote>There is nothing to report yet.</SettingsNote>
          )}
          {reports.sent.map((report) => (
            <Fragment key={report.nonce}>
              <SettingsSection>Sent weekly report, week of {weekWords(report)}</SettingsSection>
              <ReportWords report={report} />
            </Fragment>
          ))}
        </>
      )}
    </>
  );
}

/**
 * The Share usage data switch as a settings section, and behind See what
 * is sent a dialog of what each sender sends: the events that wait and
 * the last ones sent, exactly as they leave, and a Server's weekly
 * performance reports. `sharing` is null until it is read.
 * @category Settings
 */
export function UsageData({
  sharing,
  onShare,
  help,
  senders,
  failure,
  first,
}: {
  sharing: boolean | null;
  onShare: (on: boolean) => void;
  /** What the switch shares, behind its question mark. */
  help: string;
  senders: UsageSender[];
  failure?: string | null;
  /** The section opens its page. */
  first?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(0);
  const sender = senders[Math.min(picked, senders.length - 1)];
  return (
    <>
      <SettingsSection first={first === true}>Usage data</SettingsSection>
      <SettingsCard>
        <ToggleRow
          id="share-reports"
          title="Share usage data"
          help={help}
          on={sharing ?? false}
          {...(sharing !== null && { onFlip: () => onShare(!sharing) })}
        />
        <SettingsActions>
          <SettingsButton label="See what is sent" onClick={() => setOpen(true)} />
        </SettingsActions>
      </SettingsCard>
      {failure && <SettingsNote tone="bad">{failure}</SettingsNote>}
      {open && (
        <Modal title="What is sent" onClose={() => setOpen(false)} width={640}>
          <div className="hs-report-body">
            {senders.length > 1 && (
              <SettingsTabs
                label="Senders"
                value={String(picked)}
                tabs={senders.map((s, at) => ({ value: String(at), label: s.name }))}
                onPick={(value) => setPicked(Number(value))}
              />
            )}
            {sender && <SenderData sender={sender} />}
          </div>
        </Modal>
      )}
    </>
  );
}
