import { useState } from 'react';
import { Button } from './Button.js';

/** One `inference.ask`, in the shape every front door renders from. */
export interface AskCardView {
  askId: string;
  kind: 'permission' | 'clarify' | 'directory';
  title: string;
  detail?: string | undefined;
  /** Newline-separated options, clarify only. */
  choices?: string | undefined;
}

export interface AskAnswer {
  allow: boolean;
  text?: string;
  remember?: boolean;
}

/**
 * The approval/question card an agent turn renders when it needs the user:
 * a permission prompt, a clarify question, or a directory request. The host
 * removes the card once it forwards the answer.
 * @category Chat
 */
export function AskCard({ ask, onAnswer }: { ask: AskCardView; onAnswer: (a: AskAnswer) => void }) {
  const [remember, setRemember] = useState(false);
  const [freeText, setFreeText] = useState('');
  const choices =
    ask.choices
      ?.split('\n')
      .map((choice) => choice.trim())
      .filter(Boolean) ?? [];

  return (
    <div
      role="group"
      aria-label="The agent is asking"
      className="mb-3 flex flex-col gap-2.5 rounded-(--r) border-l-2 px-3.5 py-3"
      style={{ borderColor: 'var(--gold)', background: 'var(--panel2)' }}
    >
      <div
        className="font-mono text-[10px] tracking-[0.12em] uppercase"
        style={{ color: 'var(--fg3)' }}
      >
        {ask.kind === 'clarify' ? 'Question' : 'Approval needed'}
      </div>
      <div className="text-[14px] font-medium">{ask.title}</div>
      {ask.detail && (
        <pre
          className="m-0 max-h-40 overflow-y-auto font-mono text-[11.5px] leading-[1.6] whitespace-pre-wrap"
          style={{ color: 'var(--fg2)' }}
        >
          {ask.detail}
        </pre>
      )}

      {ask.kind === 'clarify' ? (
        <div className="flex flex-col gap-2">
          {choices.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {choices.map((choice) => (
                <Button
                  key={choice}
                  size="sm"
                  variant="outline"
                  onClick={() => onAnswer({ allow: true, text: choice })}
                >
                  {choice}
                </Button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2">
            <input
              value={freeText}
              onChange={(event) => setFreeText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && freeText.trim() !== '') {
                  onAnswer({ allow: true, text: freeText.trim() });
                }
              }}
              placeholder="Or answer in your own words"
              aria-label="Answer"
              className="min-w-0 flex-1 rounded-(--r-sm) border bg-transparent px-2.5 py-1.5 text-[13px] outline-none"
              style={{ borderColor: 'var(--line)' }}
            />
            <Button
              size="sm"
              variant="gold"
              disabled={freeText.trim() === ''}
              onClick={() => onAnswer({ allow: true, text: freeText.trim() })}
            >
              Answer
            </Button>
            <Button size="sm" variant="outline" onClick={() => onAnswer({ allow: false })}>
              Dismiss
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2.5">
          <Button
            size="sm"
            variant="gold"
            onClick={() => onAnswer({ allow: true, ...(remember ? { remember: true } : {}) })}
          >
            Allow
          </Button>
          <Button size="sm" variant="outline" onClick={() => onAnswer({ allow: false })}>
            Deny
          </Button>
          {ask.kind === 'permission' && (
            <label
              className="ml-1 flex cursor-pointer items-center gap-1.5 text-[12.5px]"
              style={{ color: 'var(--fg2)' }}
            >
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
              />
              Don't ask again for this kind of action
            </label>
          )}
        </div>
      )}
    </div>
  );
}
