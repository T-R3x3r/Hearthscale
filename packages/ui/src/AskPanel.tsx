/**
 * One request that waits for the person, on an opaque card: a head with
 * the shield, the question in plain words and the app quiet at the right,
 * one sentence with the command or the path as data, below it the command
 * or what the call would do, and for a command the sandbox stopped what it
 * said of the refusal, and the answers: Not now, the first
 * option, and the durable options behind More. Enter and Escape answer
 * while no field has the focus. A question and a pick of a device list
 * their options, each on a line with its number key. A form an app's
 * server asks the person to fill shows its fields
 * under its words, the preview of a resource it offers under them, and
 * sends their values; a refused answer shows the platform's words on the
 * card. Docked on a composer or anchored on an
 * app's page, the panel ignores presses for a moment after it appears or
 * moves, so a click meant for something else cannot land on an answer.
 */
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Ask, AskAnswer, AskFacts, AskOption, DeviceFamily } from '@hearthscale/contract';
import { Button } from './Button.js';
import { Card } from './Card.js';
import { sizeWords } from './chat/tool-words.js';
import { shortKey } from './EndpointId.js';
import { AskForm } from './form/AskForm.js';
import {
  fieldProblem,
  formContent,
  initialValues,
  readForm,
  type FormResource,
  type FormValues,
  type OwnResources,
} from './form/fields.js';
import { Kbd } from './Kbd.js';
import { AskGlyph, ChevronDownGlyph, CloseGlyph } from './shell-icons.js';
import { IconButton } from './Button.js';
import { useNarrow } from './narrow.js';
import { MenuSurface, MItem, type MenuAnchor } from './ShellMenu.js';

/** How long a press is ignored after the panel appears or moves. */
const GUARD_MS = 500;

/** The width under which the key hints go and the answers wrap. */
const NARROW_PX = 400;

export interface AskPanelProps {
  ask: Ask;
  appName: string;
  /** The asking app's `environment.network`, the hosts a form's pictures
   *  may come from. */
  network: string[];
  /** The host's read of a form's picture from the network: the bytes at
   *  its `https:` address, with no redirect followed, as a `data:` one. */
  readPicture?(src: string): Promise<string>;
  /** The helper conversation the request was raised in, by its title. */
  helper?: string;
  /** The conversation the request belongs to, by its title, where the
   *  panel shows apart from it. */
  conversation?: string;
  /** How many requests wait, this one first. */
  count: number;
  placement: 'docked' | 'floating';
  /** When the panel last appeared or moved, for the press guard. */
  since: number;
  /** Whether Enter, Escape and the number keys answer this panel: not
   *  while another panel is in front of it. */
  keys: boolean;
  /** Answers the request; a form's answer resolves to the platform's words
   *  when it refused the values, else null. */
  onAnswer(answer: AskAnswer): Promise<string | null> | void;
  /** The host's picker for an option that picks a folder or a file. */
  onPick(shape: 'folder' | 'file'): Promise<string | null>;
  /** The host's picker of the person's own files or folders for a form's
   *  resource field. */
  onPickOwn?(own: OwnResources, multiple: boolean): Promise<FormResource[]>;
  /** What the preview of a resource a form offers shows, as the host
   *  draws it: the view of a tool of the server that asked, or the text of
   *  one of its resources. */
  renderPreview?(field: string, resource: FormResource): Promise<ReactNode>;
}

/** A device of each family a `device` card offers, as its words name
 *  one. */
const DEVICE_NOUNS: Record<DeviceFamily, string> = {
  hid: 'HID device',
  usb: 'USB device',
  serial: 'serial port',
  bluetooth: 'Bluetooth device',
};

/** The words the core tools' requests are put in. */
const TOOL_TITLES: Record<string, string> = {
  bash: 'Run a command?',
  write: 'Change a file?',
  edit: 'Change a file?',
  read: 'Read a file?',
  find: 'Look through a folder?',
  grep: 'Search through files?',
};

/** What a tool lets an app do, as the words after the app's name: a title
 *  in sentence case is a verb phrase, its first letter in lower case
 *  unless it starts with two capitals, as "PDF" does; a title in lower
 *  case is a name, which the app uses. */
function deed(title: string): string {
  const [first = '', second = ''] = title;
  if (first === first.toLowerCase()) return `use ${title}`;
  if (second !== second.toLowerCase()) return title;
  return `${first.toLowerCase()}${title.slice(1)}`;
}

/** Where a path, a host or an address may break: after a separator, so a
 *  line never breaks inside a name. */
const SEPARATED = /(?<=[\\/.:@?&=])/;

function Data({ children }: { children: string | undefined }) {
  return (
    <code className="hs-ask-data">
      {(children ?? '').split(SEPARATED).map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {part}
        </Fragment>
      ))}
    </code>
  );
}

/** An app's words as a sentence, ended with a full stop where they end
 *  with no mark of their own. */
function sentence(words: string): string {
  return /[.!?]$/.test(words.trim()) ? words : `${words}.`;
}

/** A SHA-256 in hexadecimal as a server's settings show it: upper-case
 *  pairs between colons. */
function fingerprint(hex: string): string {
  return (hex.toUpperCase().match(/../g) ?? []).join(':');
}

/** A tool call's arguments as an object, or null where they are none or
 *  do not parse as one. */
function argumentsOf(text: string | undefined): Record<string, unknown> | null {
  if (text === undefined) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** One edit of the core `edit` tool: the text it takes out and the text
 *  it puts in its place. */
interface Edit {
  oldText: string;
  newText: string;
}

function editsOf(value: unknown): Edit[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((edit: unknown) => {
    const { oldText, newText } = (edit ?? {}) as Record<string, unknown>;
    return typeof oldText === 'string' && typeof newText === 'string' ? [{ oldText, newText }] : [];
  });
}

/** The lines an edit takes out, then the lines it puts in. */
function EditLines({ edits }: { edits: Edit[] }) {
  return (
    <div className="hs-ask-command hs-ask-change hs-scroll">
      {edits.map((edit, i) => (
        <span key={i} className="hs-ask-hunk">
          {edit.oldText.split('\n').map((line, j) => (
            <span key={`o${j}`} className="hs-ask-line" data-kind="del">
              <span className="hs-ask-sign">−</span>
              {line}
            </span>
          ))}
          {edit.newText.split('\n').map((line, j) => (
            <span key={`n${j}`} className="hs-ask-line" data-kind="add">
              <span className="hs-ask-sign">+</span>
              {line}
            </span>
          ))}
        </span>
      ))}
    </div>
  );
}

/** Each argument of a call on a line of its own, its name before it: a
 *  text as it stands, anything else as JSON. */
function argumentLines(args: Record<string, unknown>): string {
  return Object.entries(args)
    .map(([name, value]) => `${name}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
    .join('\n');
}

/** What a tool call would do, under the card's sentence: the text a core
 *  `write` puts in the file, the lines a core `edit` changes, the pattern
 *  a core `find` or `grep` looks for, and each argument of any other tool
 *  on a line; nothing for a call that takes none. The core file tools name
 *  their file in the sentence. */
function CallShown({ ask }: { ask: Ask }) {
  const { facts } = ask;
  const args = argumentsOf(facts.arguments);
  if (args === null) {
    return facts.arguments ? (
      <pre className="hs-ask-command hs-scroll">{facts.arguments}</pre>
    ) : null;
  }
  const core = facts.source === undefined;
  if (core && facts.tool === 'write' && typeof args.content === 'string') {
    return <pre className="hs-ask-command hs-scroll">{args.content}</pre>;
  }
  const edits = core && facts.tool === 'edit' ? editsOf(args.edits) : [];
  if (edits.length > 0) return <EditLines edits={edits} />;
  if (core && (facts.tool === 'find' || facts.tool === 'grep' || facts.tool === 'read')) {
    return typeof args.pattern === 'string' ? (
      <pre className="hs-ask-command hs-scroll">{args.pattern}</pre>
    ) : null;
  }
  return Object.keys(args).length > 0 ? (
    <pre className="hs-ask-command hs-scroll">{argumentLines(args)}</pre>
  ) : null;
}

/** What an app's or a connector's tool call would do, as its input stands,
 *  one press away; nothing for a call that takes none. */
function FoldedCall({ ask }: { ask: Ask }) {
  const [open, setOpen] = useState(false);
  const { arguments: input } = ask.facts;
  const args = argumentsOf(input);
  if (!input || (args !== null && Object.keys(args).length === 0)) return null;
  return (
    <>
      <Button
        className="hs-ask-fold"
        size="sm"
        variant="ghost"
        trailingIcon={<ChevronDownGlyph size={10} />}
        aria-expanded={open}
        onClick={() => setOpen((shown) => !shown)}
      >
        {open ? 'Hide the input' : 'Show the input'}
      </Button>
      {open && <CallShown ask={ask} />}
    </>
  );
}

/** The host of a sign-in's address, as the person knows the service. */
export function serviceOf(address: string | undefined): string {
  return (address && URL.parse(address)?.host) || 'a service';
}

/** Whether an install request names the model and the room it takes. */
const installable = (facts: AskFacts): facts is AskFacts & { model: string; sizeBytes: number } =>
  facts.model !== undefined && facts.sizeBytes !== undefined;

/** The page an app's sign-in card sends the person to. */
const signInPage = (facts: AskFacts) =>
  facts.userCode ? facts.verificationUri : facts.authorizationEndpoint;

/** The device grant's step: the address to open and the code to enter. */
function DeviceCode({ facts }: { facts: AskFacts }) {
  return (
    <>
      Open <Data>{facts.verificationUri ?? ''}</Data> and enter the code{' '}
      <Data>{facts.userCode}</Data>.
    </>
  );
}

/** What a request asks, as its title. */
export function askTitle(ask: Ask, appName: string): string {
  const { facts } = ask;
  if (ask.kind.startsWith('app:')) return facts.title ?? `${appName} asks`;
  switch (ask.kind) {
    case 'question':
      return 'Question';
    case 'elicitation':
      return facts.title ?? facts.tool ?? `${appName} asks`;
    case 'root':
      return facts.purpose
        ? `Choose a ${facts.shape ?? 'folder'} for ${appName}?`
        : `Open a ${facts.shape ?? 'folder'} outside ${appName}’s reach?`;
    case 'account':
      return facts.schema
        ? `Add your ${facts.title ?? ''} account?`
        : `Which ${facts.title ?? ''} account should ${appName} use?`;
    case 'net.host':
      return facts.certificate
        ? `Trust the certificate of ${facts.hosts?.[0] ?? 'a server'}?`
        : `Let ${appName} reach ${facts.hosts?.[0] ?? 'a server'}?`;
    case 'model.install':
      if (facts.model) return `Install ${facts.model} for ${appName}?`;
      break;
    case 'terminal':
      return 'Use your own shell?';
    case 'device':
      return `Which ${facts.family ? DEVICE_NOUNS[facts.family] : 'device'} should ${appName} use?`;
    case 'sandbox.violation':
      return facts.running ? 'The sandbox holds a command' : 'The sandbox stopped a command';
    case 'connector.tools':
      return `New tools from ${facts.sourceName ?? 'a connector'}`;
    case 'connector.login':
      return `Sign in to ${facts.sourceName ?? 'a connector'}?`;
    case 'app.login':
      return `Sign in to ${serviceOf(signInPage(facts))} for ${appName}?`;
    case 'app.dev':
      return 'Link an app in development?';
    case 'pair':
      if (facts.computer) return `Let ${facts.computer} drive this one?`;
      break;
    case 'tool': {
      if (facts.label) return `${facts.title ?? facts.tool ?? 'Use a tool'}?`;
      if (facts.title)
        return TOOL_TITLES[facts.tool ?? ''] ?? `Let ${appName} ${deed(facts.title)}?`;
      return `Let ${appName} use ${facts.source ?? facts.tool}?`;
    }
  }
  return facts.title ?? `${appName} asks`;
}

/** What the sandbox held, by the tool that started it: a `bash` command,
 *  `python` code, or a program of the app. */
function Fenced({ tool, appName }: { tool: string | undefined; appName: string }) {
  if (tool === 'bash') {
    return (
      <>
        {appName}’s <Data>bash</Data> command
      </>
    );
  }
  if (tool === 'python') {
    return (
      <>
        {appName}’s <Data>python</Data> code
      </>
    );
  }
  return <>{appName}’s command</>;
}

/** The request in one sentence, with the command or the path as data. */
function Body({ ask, appName }: { ask: Ask; appName: string }) {
  const { facts } = ask;
  if (ask.kind.startsWith('app:')) return <>{facts.text}</>;
  switch (ask.kind) {
    case 'question':
      return <>{facts.question}</>;
    case 'elicitation':
      return <span className="hs-ask-message">{facts.text}</span>;
    case 'root':
      return facts.purpose ? (
        <>
          The {facts.shape ?? 'folder'} is for this: {facts.purpose}
        </>
      ) : (
        <>
          The {facts.shape ?? 'folder'} <Data>{facts.path ?? ''}</Data> is outside every folder{' '}
          {appName} reaches.
        </>
      );
    case 'account':
      return <>The account is for this: {sentence(facts.purpose ?? '')}</>;
    case 'net.host':
      return facts.certificate ? (
        <>
          No authority your system trusts signed the certificate of{' '}
          <Data>{facts.hosts?.[0] ?? ''}</Data>. The connection is for this:{' '}
          {sentence(facts.purpose ?? '')} Allow only if the server shows this fingerprint:{' '}
          <Data>{fingerprint(facts.certificate)}</Data>
        </>
      ) : (
        <>
          The connection to <Data>{facts.hosts?.[0] ?? ''}</Data> is for this:{' '}
          {sentence(facts.purpose ?? '')}
        </>
      );
    case 'model.install':
      if (!installable(facts)) return null;
      return facts.server ? (
        <>
          {facts.model} installs on {facts.server} once the person there approves it. It takes{' '}
          {sizeWords(facts.sizeBytes)} there.
        </>
      ) : (
        <>
          {facts.model} takes {sizeWords(facts.sizeBytes)} on this device.
        </>
      );
    case 'terminal':
      return (
        <>
          Your own shell opens outside the sandbox, in <Data>{facts.path ?? ''}</Data>, and runs
          with your access.
        </>
      );
    case 'sandbox.violation':
      return facts.running ? (
        <>
          <Fenced tool={facts.tool} appName={appName} /> needs to reach{' '}
          {(facts.hosts ?? []).map((what) => (
            <Data key={what}>{what}</Data>
          ))}
          . It waits for your answer.
        </>
      ) : (
        <>
          <Fenced tool={facts.tool} appName={appName} /> tried to reach{' '}
          {[...(facts.paths ?? []), ...(facts.hosts ?? [])].map((what) => (
            <Data key={what}>{what}</Data>
          ))}
          . It ran to its end, so it may have changed files before that.
        </>
      );
    case 'connector.tools':
      return (
        <>
          {appName} would get these tools:
          <span className="hs-ask-tools">
            {(facts.tools ?? []).map((t) => (
              <span key={t.name} className="hs-ask-tool">
                <span className="hs-ask-tool-name">{t.name}</span>
                <span className="hs-ask-tool-text">{t.description}</span>
              </span>
            ))}
          </span>
        </>
      );
    case 'connector.login':
      return facts.userCode ? (
        <DeviceCode facts={facts} />
      ) : (
        <>Your browser opens {serviceOf(facts.authorizationEndpoint)}.</>
      );
    case 'app.login':
      return (
        <>
          {facts.userCode ? (
            <DeviceCode facts={facts} />
          ) : (
            <>Your browser opens {serviceOf(facts.authorizationEndpoint)}.</>
          )}{' '}
          {appName} gets separate access there
          {facts.scopes?.length ? (
            <>
              , for{' '}
              {facts.scopes.map((scope, i) => (
                <Fragment key={scope}>
                  {i > 0 && ', '}
                  <Data>{scope}</Data>
                </Fragment>
              ))}
            </>
          ) : null}
          .
        </>
      );
    case 'app.dev':
      return (
        <>
          A folder links as an app in development: <Data>{facts.path ?? ''}</Data>. The code runs on
          this device.
        </>
      );
    case 'device':
      return <>{appName} gets the one you pick, and no other.</>;
    case 'pair':
      return facts.computer && facts.endpointId ? (
        <>
          {facts.computer} asks to drive Hearthscale here with your full authority, as a window here
          does. Its endpoint id is <Data>{shortKey(facts.endpointId)}</Data>; that device shows its
          own in Settings, under Permissions.
        </>
      ) : null;
  }
  if (facts.label) return <>The button said: {facts.label}</>;
  if (facts.command !== undefined) return <>The command runs once you allow it.</>;
  if (facts.path) {
    return (
      <>
        The request is for <Data>{facts.path}</Data>.
      </>
    );
  }
  // One blank line holds the card's height until the sentence is written.
  if (facts.writing && !facts.via?.length) return <>&nbsp;</>;
  const tool = facts.title ?? facts.tool;
  const from = facts.sourceName && facts.sourceName !== appName ? ` from ${facts.sourceName}` : '';
  if (facts.plain && !facts.via?.length) {
    return (
      <>
        {facts.plain}
        {from && ` (${facts.sourceName})`}
      </>
    );
  }
  return facts.via?.length ? (
    <>
      This comes from {appName} through {facts.via.join(' and ')}, and uses {tool}
      {from}.{facts.plain && ` ${facts.plain}`}
    </>
  ) : (
    <>
      This uses {tool}
      {from}.
    </>
  );
}

/** The card's words and what follows them; a form's words, fields and
 *  preview scroll as one inside the card. */
function AskContent({ scroll, children }: { scroll: boolean; children: ReactNode }) {
  return scroll ? <div className="hs-ask-scroll hs-scroll">{children}</div> : <>{children}</>;
}

const editable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

/** @category Chat */
export function AskPanel({
  ask,
  appName,
  network,
  helper,
  conversation,
  count,
  placement,
  since,
  keys,
  onAnswer,
  onPick,
  onPickOwn,
  renderPreview,
  readPicture,
}: AskPanelProps) {
  const { facts } = ask;
  const question = ask.kind === 'question' || ask.kind.startsWith('app:');
  /** A card whose answers are its options, each on a line of its own. */
  const listed = question || ask.kind === 'device';
  const asking = facts.schema !== undefined;
  /** A form's fields; null for a form the card cannot draw. */
  const form = useMemo(
    () => (asking ? readForm(facts.schema, network) : null),
    [asking, facts.schema, network],
  );
  /** A request the card offers no way to allow: a form it cannot draw, a
   *  pairing that does not name the computer and its endpoint id, or an
   *  install that does not name the model and the room it takes. */
  const unreadable = asking
    ? !form
    : (ask.kind === 'pair' && !(facts.computer && facts.endpointId)) ||
      (ask.kind === 'model.install' && !installable(facts));
  const [values, setValues] = useState<FormValues>(() => (form ? initialValues(form) : {}));
  const [checked, setChecked] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  /** The preview open on the card: its resource's title, and what it
   *  shows, or why it shows nothing. */
  const [preview, setPreview] = useState<{
    key: string;
    title: string;
    shown?: ReactNode;
    words?: string;
  } | null>(null);
  const [first, ...rest] = ask.options;
  const [more, setMore] = useState<MenuAnchor | null>(null);
  const [picking, setPicking] = useState(false);
  const [box, narrow] = useNarrow(NARROW_PX);
  const latest = useRef({ since, onAnswer, onPick, values });
  latest.current = { since, onAnswer, onPick, values };

  const guarded = () => Date.now() - latest.current.since < GUARD_MS;

  /** Sends a form's values once each field holds one it may send; a
   *  refusal leaves the card with the platform's words. */
  const send = () => {
    if (guarded() || sending || !form) return;
    const held = latest.current.values;
    setChecked(true);
    if (form.some((field) => fieldProblem(field, held[field.name] ?? field.initial))) return;
    const content = formContent(form, held);
    setSending(true);
    setRefusal(null);
    void Promise.resolve(
      latest.current.onAnswer({
        allow: true,
        ...(first && { option: first.id }),
        content,
      }),
    ).then((words) => {
      if (!words) return;
      setRefusal(words);
      setSending(false);
    });
  };

  /** Opens the preview of a resource on the card, in place of the one it
   *  shows. */
  const openPreview = (field: string, resource: FormResource) => {
    if (!renderPreview) return;
    const key = `${field}:${resource.uri}`;
    setPreview({ key, title: resource.title });
    renderPreview(field, resource).then(
      (shown) => setPreview((held) => (held?.key === key ? { ...held, shown } : held)),
      (e: unknown) =>
        setPreview((held) =>
          held?.key === key ? { ...held, words: e instanceof Error ? e.message : String(e) } : held,
        ),
    );
  };

  const choose = (option: AskOption | undefined) => {
    if (guarded() || picking || unreadable) return;
    if (asking) {
      send();
      return;
    }
    if (!option) {
      latest.current.onAnswer({ allow: true });
      return;
    }
    if (option.pick) {
      setPicking(true);
      void latest.current.onPick(option.pick).then((path) => {
        setPicking(false);
        if (path) latest.current.onAnswer({ allow: true, option: option.id, path });
      });
      return;
    }
    latest.current.onAnswer({ allow: true, option: option.id });
  };
  const decline = () => {
    if (!guarded()) latest.current.onAnswer({ allow: false });
  };

  const chooseRef = useRef(choose);
  chooseRef.current = choose;
  const declineRef = useRef(decline);
  declineRef.current = decline;
  // The panel listens on the document, which a key reaches before the
  // window, so an Escape it answers closes no mode behind it.
  useEffect(() => {
    if (!keys) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (editable(event.target)) return;
      // Enter on a focused control presses that control, and a field inside a
      // form sends the form; only an Enter that no control takes chooses the
      // first option.
      const ownEnter =
        event.target instanceof HTMLElement &&
        event.target.closest(
          '.hs-ask-form, button, a[href], select, summary, [role="button"], [role^="menuitem"], [role="option"], [role="checkbox"], [role="switch"], [role="tab"]',
        );
      if (event.key === 'Enter' && !event.shiftKey && !ownEnter) {
        event.preventDefault();
        chooseRef.current(first);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        declineRef.current();
      } else if (listed && /^[1-9]$/.test(event.key)) {
        const option = ask.options[Number(event.key) - 1];
        if (option) {
          event.preventDefault();
          chooseRef.current(option);
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [ask, first, listed, keys]);

  const data = facts.command;
  /** What a command that ran to its end said of the refusal. */
  const refused = ask.kind === 'sandbox.violation' && !facts.running ? facts.stderr : undefined;
  return (
    <div
      ref={box}
      className="hs-ask"
      data-placement={placement}
      data-narrow={narrow ? 'true' : undefined}
    >
      <Card variant="gate" tone={question || asking ? 'info' : 'warn'}>
        <div className="hs-ask-head">
          <span className="hs-ask-mark">
            <AskGlyph size={15} />
          </span>
          <span className="hs-ask-title">{askTitle(ask, appName)}</span>
          <span className="hs-ask-app">
            {[
              appName,
              conversation && `in the conversation ${conversation}`,
              helper && `in the helper ${helper}`,
            ]
              .filter(Boolean)
              .join(', ')}
          </span>
          {count > 1 && <span className="hs-ask-count">1 of {count}</span>}
        </div>
        <AskContent scroll={asking}>
          <div className="hs-ask-body">
            <Body ask={ask} appName={appName} />
            {facts.unfenced && (
              <span className="hs-ask-note">
                No sandbox holds this command: it runs with your own access.
              </span>
            )}
            {unreadable && (
              <span className="hs-ask-note">
                Hearthscale cannot show this {asking ? 'form' : 'request'}.
              </span>
            )}
          </div>
          {data !== undefined ? (
            <>
              <pre className="hs-ask-command hs-scroll">{data}</pre>
              {refused && <pre className="hs-ask-command hs-scroll">{refused}</pre>}
            </>
          ) : facts.plain || facts.writing ? (
            <FoldedCall ask={ask} />
          ) : (
            ask.kind === 'tool' && <CallShown ask={ask} />
          )}
          {form && form.length > 0 && (
            <AskForm
              fields={form}
              values={values}
              onChange={setValues}
              checked={checked}
              onSubmit={() => chooseRef.current(first)}
              {...(onPickOwn && { onPickOwn })}
              {...(renderPreview && { onPreview: openPreview })}
              {...(readPicture && { readPicture })}
            />
          )}
          {preview && (
            <div className="hs-ask-preview">
              <div className="hs-ask-preview-head">
                <span className="hs-ask-preview-title">{preview.title}</span>
                <IconButton
                  aria-label="Close the preview"
                  size="sm"
                  onClick={() => setPreview(null)}
                >
                  <CloseGlyph />
                </IconButton>
              </div>
              {preview.words ? (
                <span className="hs-ask-refusal">{preview.words}</span>
              ) : (
                preview.shown
              )}
            </div>
          )}
        </AskContent>
        {refusal && <span className="hs-ask-refusal">{refusal}</span>}
        {listed ? (
          <div className="hs-ask-options">
            {ask.options.map((option, i) => (
              <button
                key={option.id}
                type="button"
                className="hs-ask-option hs-hovbox"
                onClick={() => choose(option)}
              >
                <Kbd>{i + 1}</Kbd>
                {option.label}
              </button>
            ))}
            <Button size="sm" variant="ghost" onClick={decline}>
              Cancel
            </Button>
          </div>
        ) : (
          <div className="hs-ask-actions">
            <span className="hs-ask-keys">
              <Kbd>Enter</Kbd>
              <Kbd>Esc</Kbd>
            </span>
            {rest.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                trailingIcon={<ChevronDownGlyph size={10} />}
                onClick={(e) => setMore(more ? null : { key: 'more', element: e.currentTarget })}
              >
                More
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={decline}>
              Not now
            </Button>
            {!unreadable && (
              <Button
                size="sm"
                variant="primary"
                disabled={picking || sending}
                onClick={() => choose(first)}
              >
                {first?.label ?? 'Allow'}
              </Button>
            )}
          </div>
        )}
        {more && (
          <MenuSurface
            anchor={more}
            dir="up"
            align="right"
            keyboard
            onDismiss={() => setMore(null)}
          >
            {rest.map((option) => (
              <MItem
                key={option.id}
                label={option.label}
                onClick={() => {
                  setMore(null);
                  choose(option);
                }}
              />
            ))}
          </MenuSurface>
        )}
      </Card>
    </div>
  );
}
