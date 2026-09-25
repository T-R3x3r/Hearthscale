/**
 * One card for one ask, over the permission gate: the kind and the tool
 * in the header, what the app wants in a sentence with the path or the
 * command as data, the reason the card was raised, and the options the
 * core computed as its buttons. Renders inside `.hs-shell`.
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

/** @category Chat */
export function AskCard({ ask, appName, onAnswer }: AskCardProps) {
  const { facts } = ask;
  const tool = facts.tool ?? '';
  const word = TOOL_WORDS[tool] ?? tool;
  const question = ask.kind.startsWith('app:');
  const label =
    ask.kind === 'tool'
      ? `PERMISSION · ${word.toUpperCase()}`
      : ask.kind === 'root'
        ? 'PERMISSION · FOLDER'
        : ask.kind === 'sandbox.violation'
          ? 'SANDBOX · OUTSIDE THE FENCE'
          : ask.kind === 'origin'
            ? 'PERMISSION · SIGNED-IN SITE'
            : question
              ? `${appName.toUpperCase()} · ${(facts.title ?? 'A QUESTION').toUpperCase()}`
              : `PERMISSION · ${ask.kind.toUpperCase()}`;
  const verb =
    tool === 'read'
      ? 'read'
      : tool === 'write' || tool === 'edit'
        ? 'change'
        : tool === 'find' || tool === 'grep'
          ? 'search'
          : tool === 'bash'
            ? 'run a command'
            : `use ${tool}`;
  const sentence = question ? (
    <>{facts.text}</>
  ) : ask.kind === 'origin' ? (
    <>
      {appName} wants to read <Chip>{facts.origin ?? ''}</Chip>, where you are signed in
    </>
  ) : ask.kind === 'sandbox.violation' ? (
    <>
      {appName}’s command tried to reach outside its fence:{' '}
      {[...(facts.paths ?? []), ...(facts.hosts ?? [])].map((what) => (
        <Chip key={what}>{what}</Chip>
      ))}
      {facts.notPreChecked && 'it ran longer than the fence pre-checks'}
    </>
  ) : facts.command !== undefined ? (
    <>{appName} wants to run a command</>
  ) : (
    <>
      {appName} wants to {verb} {facts.path && <Chip>{facts.path}</Chip>}
    </>
  );
  const detail = [
    facts.denyRead && 'This folder holds credentials or a browser profile.',
    facts.unfenced && 'No fence holds this command: it runs with your own access.',
    ask.kind === 'root' && `The folder is outside every folder ${appName} reaches.`,
  ].filter(Boolean);
  const [first, ...rest] = ask.options;
  return (
    <PermissionCard
      label={label}
      detail={
        <>
          {facts.command !== undefined && (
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
              {facts.command}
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
