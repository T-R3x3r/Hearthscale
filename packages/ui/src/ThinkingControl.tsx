/**
 * How much the model of a conversation thinks before it answers, beside
 * the model picker: the thinking mark with the level in force, and a menu
 * of Default, the level of the conversation's agent or else of its model,
 * then the levels the model has, least first. The conversation's own level
 * is checked, else Default. A model whose own settings think at none of
 * its levels shows the mark alone.
 */
import { useState } from 'react';
import { REASONING_LABELS, type Reasoning } from '@hearthscale/contract';
import { BrainGlyph, ChevronDownGlyph } from './shell-icons.js';
import { MDivider, MItem, MenuSurface, useFloatingTips, type MenuAnchor } from './ShellMenu.js';

export interface ThinkingControlProps {
  /** The levels the model has, least first. */
  levels: Reasoning[];
  /** The level the next turn thinks at; null where it is none of them. */
  level: Reasoning | null;
  /** Whether the conversation thinks at a level of its own. */
  picked: boolean;
  /** A level of the conversation's own, or null for Default. */
  onChange: (level: Reasoning | null) => void;
}

/** @category Models */
export function ThinkingControl({ levels, level, picked, onChange }: ThinkingControlProps) {
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const { hover, tip } = useFloatingTips()('thinking', anchor ? undefined : 'Thinking');
  return (
    <span className="hs-thinking">
      <button
        type="button"
        className={`hs-thinking-trigger hs-hovbox${anchor ? ' hs-boxsel' : ''}`}
        aria-label="Thinking"
        onClick={(e) => setAnchor(anchor ? null : { key: 'thinking', element: e.currentTarget })}
        {...hover}
      >
        <BrainGlyph size={14} />
        {level && <span className="hs-thinking-name">{REASONING_LABELS[level]}</span>}
        <ChevronDownGlyph size={11} className="hs-thinking-chevron" />
        {tip}
      </button>
      {anchor && (
        <MenuSurface anchor={anchor} align="right" keyboard onDismiss={() => setAnchor(null)}>
          <MItem
            label="Default"
            checked={!picked}
            onClick={() => {
              setAnchor(null);
              onChange(null);
            }}
          />
          <MDivider />
          {levels.map((one) => (
            <MItem
              key={one}
              label={REASONING_LABELS[one]}
              checked={picked && one === level}
              onClick={() => {
                setAnchor(null);
                onChange(one);
              }}
            />
          ))}
        </MenuSurface>
      )}
    </span>
  );
}
