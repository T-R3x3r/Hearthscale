/**
 * One card for one ask, over the permission gate: the act in words in the
 * header, what the app wants in a sentence with the path or the command
 * as data, the reason the card was raised, and the options the core
 * computed as its buttons. Renders inside `.hs-shell`.
 */
import type { Ask, AskAnswer } from '@hearthscale/contract';
import { PermissionCard } from './PermissionCard.js';

/** The words a core tool's row and card use. */
export const TOOL_WORDS: Record<string, string> = {
  read: 'Read',
  write: 'Write',
  edit: 'Edit',
  find: 'Find',
  grep: 'Search',
  bash: 'Run',
};

export interface AskCardProps {
  ask: Ask;
  /** The app's name, for the sentence. */
  appName: string;
  onAnswer: (answer: AskAnswer) => void;
}

function Chip({ children }: { children: string }) {
  return (
    <code
      style={{
        fontFamily: 'var(--font-mono)',
        fontSize: 'var(--fs-mono)',
        padding: '1px 6px',
        borderRadius: 'var(--r-ctl)',
        background: 'var(--hov)',
        wordBreak: 'break-all',
      }}
    >
      {children}
    </code>
  );
}

/** What a card is about, in the words of its header. */
export function askLabel(ask: Ask, appName: string): string {
  const { facts } = ask;
  const tool = facts.tool ?? '';
  const act = facts.title ?? TOOL_WORDS[tool] ?? tool;
  if (ask.kind === 'tool') return act;
  if (ask.kind === 'root') return 'A folder outside its reach';
  if (ask.kind === 'sandbox.violation') return 'Outside the sandbox';
  if (ask.kind === 'terminal') return 'Your shell';
  if (ask.kind === 'connector.tools') return `New tools from ${facts.connector ?? 'a connector'}`;
  if (ask.kind.startsWith('app:')) return `${appName} asks: ${facts.title ?? 'a question'}`;
  return act || ask.kind;
}

/** @category Chat */
export function AskCard({ ask, appName, onAnswer }: AskCardProps) {
  const { facts } = ask;
  const tool = facts.tool ?? '';
  const act = facts.title ?? TOOL_WORDS[tool] ?? tool;
  const question = ask.kind.startsWith('app:');
  const label = askLabel(ask, appName);
  const sentence = question ? (
    <>{facts.text}</>
  ) : ask.kind === 'sandbox.violation' ? (
    <>
      {appName}’s command tried to reach outside its fence:{' '}
      {[...(facts.paths ?? []), ...(facts.hosts ?? [])].map((what) => (
        <Chip key={what}>{what}</Chip>
      ))}
      {facts.notPreChecked && 'it ran longer than the fence pre-checks'}
    </>
  ) : ask.kind === 'terminal' ? (
    <>
      {appName} wants to {facts.title?.toLowerCase() ?? 'use your shell'} in{' '}
      <Chip>{facts.path ?? ''}</Chip>
    </>
  ) : ask.kind === 'connector.tools' ? (
    <>
      {appName} would get{' '}
      {(facts.tools ?? []).map((t) => (
        <Chip key={t.name}>{t.name}</Chip>
      ))}
    </>
  ) : ask.kind === 'root' ? (
    <>
      {appName} wants to {act.toLowerCase()} <Chip>{facts.path ?? ''}</Chip>
    </>
  ) : facts.command !== undefined ? (
    <>{appName} wants to run a command</>
  ) : (
    <>
      {appName} wants to use “{act}”{facts.path && <> on </>}
      {facts.path && <Chip>{facts.path}</Chip>}
    </>
  );
  const detail = [
    facts.label && `The button said: ${facts.label}`,
    facts.unfenced && 'No fence holds this command: it runs with your own access.',
    ask.kind === 'root' && `The folder is outside every folder ${appName} reaches.`,
  ].filter(Boolean);
  const data = ask.kind === 'sandbox.violation' ? facts.stderr : facts.command;
  const [first, ...rest] = ask.options;
  return (
    <PermissionCard
      label={label}
      detail={
        <>
          {data !== undefined && (
            <pre
              style={{
                margin: '0 0 6px',
                padding: '8px 10px',
                borderRadius: 'var(--r-ctl)',
                background: 'var(--hov)',
                fontFamily: 'var(--font-mono)',
                fontSize: 'var(--fs-mono)',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
              }}
            >
              {data}
            </pre>
          )}
          {detail.join(' ')}
        </>
      }
      extra={rest.map((option) => (
        <span
          key={option.id}
          className="hs-glassbtn hs-inktext"
          onClick={() => onAnswer({ allow: true, option: option.id })}
          style={{
            padding: '5px 12px',
            fontSize: 'var(--fs-body)',
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          {option.label}
        </span>
      ))}
      acceptLabel={first?.label ?? 'Allow'}
      declineLabel={question ? 'Cancel' : 'Not now'}
      onAccept={() => onAnswer({ allow: true, ...(first && { option: first.id }) })}
      onDecline={() => onAnswer({ allow: false })}
    >
      {sentence}
    </PermissionCard>
  );
}
