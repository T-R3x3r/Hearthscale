import type { Ask } from '@hearthscale/contract';
import { AskPanel } from '@hearthscale/ui';

// A request that waits for the person: one card in the warning hue, or the information hue for an
// app's question or a form. Docked, it is the top drawer of the composer; else it floats over the
// window.

const stage: React.CSSProperties = {
  width: 560,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
};

const base = {
  principal: { kind: 'app' as const, id: 'ash' },
  chain: [],
  openedAt: '2026-09-26T10:00:00Z',
};

const command: Ask = {
  ...base,
  id: 'a1',
  kind: 'tool',
  facts: { tool: 'bash', command: 'npm install --save-dev vite' },
  options: [
    { id: 'once', label: 'Run' },
    { id: 'session', label: 'Allow for this session' },
    { id: 'always', label: 'Always allow' },
  ],
};

const folder: Ask = {
  ...base,
  id: 'a2',
  kind: 'root',
  facts: { purpose: 'the notes it keeps', shape: 'folder' },
  options: [{ id: 'pick', label: 'Choose a folder…', pick: 'folder' }],
};

const question: Ask = {
  ...base,
  id: 'a3',
  kind: 'app:ash/format',
  facts: { title: 'Which format?', text: 'The report can be written as a document or a sheet.' },
  options: [
    { id: 'doc', label: 'A document' },
    { id: 'sheet', label: 'A sheet' },
  ],
};

const form: Ask = {
  ...base,
  id: 'a4',
  kind: 'elicitation',
  facts: {
    title: 'Review a part',
    text: 'Review a CAD reference',
    schema: {
      type: 'object',
      required: ['reference', 'priority'],
      properties: {
        reference: { type: 'string', title: 'CAD or file URI', format: 'uri' },
        priority: { type: 'string', title: 'Priority', enum: ['low', 'normal', 'high'] },
        approved: { type: 'boolean', title: 'Approved' },
        tolerance: { type: 'number', title: 'Tolerance (mm)', minimum: 0, maximum: 10 },
      },
    },
  },
  options: [{ id: 'yes', label: 'Send' }],
};

const noop = () => undefined;
const pick = async () => null;

/** A command waits, with its durable answers under More. */
export function Command() {
  return (
    <div className="hs-shell" style={stage}>
      <AskPanel
        ask={command}
        appName="Ash"
        network={[]}
        count={1}
        placement="floating"
        since={0}
        keys={false}
        onAnswer={noop}
        onPick={pick}
      />
    </div>
  );
}

/** A backend asks for a folder; its answer opens the picker. */
export function Folder() {
  return (
    <div className="hs-shell" style={stage}>
      <AskPanel
        ask={folder}
        appName="Scratch Note"
        network={[]}
        count={2}
        placement="floating"
        since={0}
        keys={false}
        onAnswer={noop}
        onPick={pick}
      />
    </div>
  );
}

/** An app's question, its options on number keys. */
export function Question() {
  return (
    <div className="hs-shell" style={stage}>
      <AskPanel
        ask={question}
        appName="Ash"
        network={[]}
        helper="Quarterly report"
        count={1}
        placement="floating"
        since={0}
        keys={false}
        onAnswer={noop}
        onPick={pick}
      />
    </div>
  );
}

/** A form an app's server asks the person to fill, each field by its kind. */
export function Form() {
  return (
    <div className="hs-shell" style={stage}>
      <AskPanel
        ask={form}
        appName="Bits & Bolts"
        network={[]}
        count={1}
        placement="floating"
        since={0}
        keys={false}
        onAnswer={noop}
        onPick={pick}
      />
    </div>
  );
}
