/**
 * How full the model's window is, as a ring in the composer's footer: the
 * arc in the muted ink, in the bad hue above nine tenths. A press opens
 * the share used in words, one sentence on compaction, what the running
 * turn spent of each limit its agent sets, the Compact action and its
 * answer, and behind Details what the summary must keep, the token count,
 * the prompt's layers and tools, the tools the conversation found and what
 * the session spent.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { HarnessView } from '@hearthscale/contract';
import { Button } from '../Button.js';
import { Meter } from '../Meter.js';
import { ChevronRightGlyph } from '../shell-icons.js';
import { MenuSurface, spaces, useFloatingTips, type MenuAnchor } from '../ShellMenu.js';
import { TextInput } from '../TextInput.js';
import { percentWords } from './tool-words.js';

export interface ContextRingHandle {
  /** Opens the ring and compacts now. */
  compact(): void;
}

interface ContextRingProps {
  session: string;
  /** Moves whenever what the session holds or runs on may have changed,
   *  so the ring reads again. */
  version: number;
  running: boolean;
  harness(session: string): Promise<HarnessView>;
  /** Folds the history now; answers what happened, in words. */
  compact(session: string, focus: string): Promise<string>;
  /** A model's display name, by its card. */
  modelLabel?: (card: string) => string | null;
}

const num = (n: number) => n.toLocaleString('en-GB');
const scaled = (n: number, unit: number, mark: string) =>
  `${(n / unit).toFixed(n >= unit * 10 ? 0 : 1).replace(/\.0$/, '')}${mark}`;
const short = (n: number) =>
  n >= 1_000_000 ? scaled(n, 1_000_000, 'M') : n >= 1000 ? scaled(n, 1000, 'k') : `${n}`;

export const ContextRing = forwardRef<ContextRingHandle, ContextRingProps>(function ContextRing(
  { session, version, running, harness, compact, modelLabel },
  ref,
) {
  const [view, setView] = useState<HarnessView | null>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const [details, setDetails] = useState(false);
  const [focus, setFocus] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [layer, setLayer] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const tips = useFloatingTips();

  const read = useCallback(() => {
    void harness(session).then(setView, () => setView(null));
  }, [harness, session]);

  useEffect(() => {
    read();
  }, [read, version]);

  const run = useCallback(() => {
    setBusy(true);
    setAnswer(null);
    void compact(session, focus.trim()).then((words) => {
      setBusy(false);
      setAnswer(words);
      read();
    });
  }, [compact, session, focus, read]);

  useImperativeHandle(
    ref,
    () => ({
      compact: () => {
        if (button.current) setAnchor({ key: 'ring', element: button.current });
        run();
      },
    }),
    [run],
  );

  const used = view ? view.estimate.prompt + view.estimate.history : 0;
  const share = view && view.contextTokens > 0 ? Math.min(1, used / view.contextTokens) : 0;
  const full = share > 0.9;
  const ringTip = tips('ring', anchor ? undefined : 'Context');
  return (
    <>
      <button
        ref={button}
        type="button"
        className="hs-ring hs-hovbox"
        aria-label={view ? `Context, ${percentWords(share)} used` : 'Context'}
        onClick={(e) => {
          if (!anchor) read();
          setAnchor(anchor ? null : { key: 'ring', element: e.currentTarget });
        }}
        {...ringTip.hover}
      >
        <Meter
          variant="ring"
          value={share}
          label="Context"
          {...(full && { tone: 'bad' as const })}
        />
        {ringTip.tip}
      </button>
      {anchor && (
        <MenuSurface
          anchor={anchor}
          dir="up"
          align="right"
          keyboard
          minWidth={spaces(75)}
          maxWidth={spaces(85)}
          onDismiss={() => setAnchor(null)}
        >
          <div className="hs-ring-panel">
            <span className="hs-ring-title">Context</span>
            <span className="hs-ring-share">
              {view
                ? view.contextTokens > 0
                  ? `${percentWords(share)} of ${short(view.contextTokens)} tokens used`
                  : `${percentWords(share)} used`
                : 'Reading…'}
            </span>
            <Meter value={share} label="Context used" {...(full && { tone: 'bad' as const })} />
            <span className="hs-ring-note">
              Older messages are compacted automatically when this fills up.
            </span>
            {view?.budget && (
              <>
                <span className="hs-ring-title">Budget for this turn</span>
                {view.budget.tokens && (
                  <>
                    <span className="hs-ring-share">
                      {short(view.budget.tokens.spent)} of {short(view.budget.tokens.limit)} tokens
                    </span>
                    <Meter
                      value={Math.min(1, view.budget.tokens.spent / view.budget.tokens.limit)}
                      label="Tokens this turn"
                    />
                  </>
                )}
                {view.budget.rounds && (
                  <>
                    <span className="hs-ring-share">
                      {num(view.budget.rounds.spent)} of {num(view.budget.rounds.limit)} requests
                    </span>
                    <Meter
                      value={Math.min(1, view.budget.rounds.spent / view.budget.rounds.limit)}
                      label="Requests this turn"
                    />
                  </>
                )}
              </>
            )}
            <div className="hs-ring-actions">
              <Button size="sm" disabled={busy || running} onClick={run}>
                {busy ? 'Compacting…' : 'Compact'}
              </Button>
              {running && !busy && (
                <span className="hs-ring-answer">Wait for the reply to finish</span>
              )}
              {answer && <span className="hs-ring-answer">{answer}</span>}
            </div>
            <button
              type="button"
              className="hs-ring-details-toggle"
              aria-expanded={details}
              onClick={() => setDetails((d) => !d)}
            >
              Details
              <span className="hs-work-chevron" data-open={details ? 'true' : 'false'}>
                <ChevronRightGlyph size={10} />
              </span>
            </button>
            {details && view && (
              <div className="hs-ring-details hs-scroll">
                <TextInput
                  placeholder="What must the summary keep?"
                  value={focus}
                  onChange={(e) => setFocus(e.target.value)}
                />
                <span className="hs-ring-fact">
                  {short(used)} of {short(view.contextTokens)} tokens on{' '}
                  {modelLabel?.(view.model) ?? view.model}
                </span>
                <span className="hs-ring-fact">
                  Spent {num(view.spent.tokens)} tokens in {num(view.spent.rounds)} requests
                </span>
                {view.deferred.found.length > 0 && (
                  <span className="hs-ring-fact">Found {view.deferred.found.join(', ')}</span>
                )}
                {view.layers.map((l) => (
                  <div key={l.name} className="hs-ring-layer">
                    <button
                      type="button"
                      className="hs-ring-layer-line"
                      onClick={() => setLayer((o) => (o === l.name ? null : l.name))}
                    >
                      <span>{l.name}</span>
                      <span className="hs-ring-cost">
                        {num(l.tokens)}
                        {l.cut ? ', cut' : ''}
                      </span>
                    </button>
                    {layer === l.name && <pre className="hs-ring-text hs-scroll">{l.text}</pre>}
                  </div>
                ))}
                {view.tools.map((t) => (
                  <div key={`tool:${t.name}`} className="hs-ring-layer-line" data-static="true">
                    <span>{t.name}</span>
                    <span className="hs-ring-cost">{num(t.tokens)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </MenuSurface>
      )}
    </>
  );
});
