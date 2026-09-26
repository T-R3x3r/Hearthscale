/**
 * The harness: the prompt as the next turn will send it, layer by layer
 * with each one's measured cost, the tool schemas' costs, the turn block,
 * the prefix hash and the context estimate. A sheet over the shell; a
 * click on the backdrop closes it. Renders inside `.hs-shell`.
 */
import { useState } from 'react';
import type { HarnessView as HarnessData } from '@hearthscale/contract';
import { SettingsButton } from './settings.js';

export interface HarnessViewProps {
  view: HarnessData;
  onClose: () => void;
  /** Folds the history now, with the focus the person typed; answers
   *  what happened, in words. */
  onSummarise?: (focus: string) => Promise<string>;
}

const num = (n: number) => n.toLocaleString('en-GB');

/** @category Chat */
export function HarnessView({ view, onClose, onSummarise }: HarnessViewProps) {
  const [open, setOpen] = useState<string | null>(null);
  const [focus, setFocus] = useState('');
  const [compacting, setCompacting] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const prefix = view.layers.reduce((sum, l) => sum + l.tokens, 0);
  const tools = view.tools.reduce((sum, t) => sum + t.tokens, 0);
  const row = (label: string, value: string) => (
    <div key={label} className="hs-harness-row">
      <span className="hs-harness-label">{label}</span>
      <span className="hs-harness-value">{value}</span>
    </div>
  );
  return (
    <div
      className="hs-sheet-shell"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="hs-sheet hs-harness" role="dialog" aria-label="Context">
        <span className="hs-sheet-title">Context</span>
        <span className="hs-sheet-hint">
          What the next request sends on {view.model}:{' '}
          {num(view.estimate.prompt + view.estimate.history)} of {num(view.contextTokens)} tokens
          {view.slots !== undefined && view.slots > 1 ? `, one of ${view.slots} slots` : ''}.
        </span>
        <div className="hs-harness-rows">
          {row('Prefix', `${num(prefix)} tokens in ${view.layers.length} layers`)}
          {row('Tools', `${num(tools)} tokens for ${view.tools.length} schemas`)}
          {row('History', `${num(view.estimate.history)} tokens`)}
          {row('Reply reserve', `${num(view.estimate.reserve)} tokens`)}
          {row('Usable for history', `${num(view.estimate.usable)} tokens`)}
          {row(
            'Compaction',
            `old output cleared past ${num(view.estimate.tier1)} tokens, folded past ${num(view.estimate.fold)}`,
          )}
          {row(
            'Spent this session',
            `${num(view.spent.tokens)} tokens in ${num(view.spent.rounds)} requests`,
          )}
          {row('Prefix hash', view.prefixHash.slice(0, 16))}
        </div>
        {onSummarise && (
          <div
            className="hs-harness-summarise"
            style={{ display: 'flex', gap: 8, alignItems: 'center' }}
          >
            <input
              className="hs-in"
              style={{ flex: 1 }}
              placeholder="What the summary must keep (optional)"
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
            />
            <SettingsButton
              label={compacting ? 'Compacting…' : 'Compact'}
              disabled={compacting}
              onClick={() => {
                setCompacting(true);
                setAnswer(null);
                void onSummarise(focus.trim()).then((words) => {
                  setCompacting(false);
                  setAnswer(words);
                });
              }}
            />
          </div>
        )}
        {answer && <span className="hs-sheet-hint">{answer}</span>}
        <div className="hs-harness-layers">
          {view.layers.map((layer) => (
            <div key={layer.name} className="hs-harness-layer">
              <div
                className="hs-hovbox hs-harness-layer-line"
                onClick={() => setOpen((o) => (o === layer.name ? null : layer.name))}
              >
                <span className="hs-harness-layer-name">{layer.name}</span>
                <span className="hs-harness-layer-cost">
                  {num(layer.tokens)} tokens{layer.cut ? ', cut to its ceiling' : ''}
                </span>
              </div>
              {open === layer.name && <pre className="hs-harness-text">{layer.text}</pre>}
            </div>
          ))}
          {view.tools.map((tool) => (
            <div key={`tool-${tool.name}`} className="hs-harness-layer">
              <div className="hs-harness-layer-line">
                <span className="hs-harness-layer-name">tool: {tool.name}</span>
                <span className="hs-harness-layer-cost">{num(tool.tokens)} tokens</span>
              </div>
            </div>
          ))}
          {view.turnBlock && (
            <div className="hs-harness-layer">
              <div
                className="hs-hovbox hs-harness-layer-line"
                onClick={() => setOpen((o) => (o === 'turn' ? null : 'turn'))}
              >
                <span className="hs-harness-layer-name">turn block</span>
                <span className="hs-harness-layer-cost">on the newest message</span>
              </div>
              {open === 'turn' && <pre className="hs-harness-text">{view.turnBlock.trim()}</pre>}
            </div>
          )}
        </div>
        <div className="hs-sheet-actions">
          <span
            className="hs-glassbtn hs-inktext hs-hovink hs-sheet-button"
            onClick={onClose}
            data-strong="true"
          >
            Close
          </span>
        </div>
      </div>
    </div>
  );
}

export interface ContextMeterProps {
  /** Tokens the next request sends, and the window one request gets. */
  used: number;
  window: number;
  onClick: () => void;
}

/** The toolbar's context meter: how full the window is, as a chip that
 *  opens the harness. @category Chat */
export function ContextMeter({ used, window, onClick }: ContextMeterProps) {
  const share = window > 0 ? Math.min(1, used / window) : 0;
  return (
    <span className="hs-tipwrap hs-hovbox hs-context-meter" onClick={onClick} title="Context">
      <span className="hs-context-bar">
        <span className="hs-context-fill" style={{ width: `${Math.round(share * 100)}%` }} />
      </span>
      <span className="hs-context-words">{Math.round(share * 100)}%</span>
    </span>
  );
}
