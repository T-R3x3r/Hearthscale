/**
 * The permission level as one control: the mark of the level in force, and
 * a menu that sets it. A `global` scope offers the three levels; an `app`
 * scope offers them under *Follow the global level*, which is what `null`
 * means. The two foot lines travel with the control, so the floor and the
 * unfenced-shell consequence are stated wherever the level is set. A
 * `plain` control offers the three levels alone, with no words under them
 * and no foot lines: a composer's menu, where the level is switched, not
 * explained.
 */
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { LevelAutoGlyph, LevelManualGlyph, LevelSkipGlyph } from './shell-icons.js';
import { anchorFrom, MenuSurface, MItem, MSection, type MenuAnchor } from './ShellMenu.js';

export type PermissionLevel = 'manual' | 'auto' | 'skip';

/** The words the menu prints, for a surface that names a level beside the
 *  control. */
export const PERMISSION_LEVEL_LABELS: Record<PermissionLevel, string> = {
  manual: 'Manual',
  auto: 'Auto',
  skip: 'Skip all',
};

const MARKS: Record<PermissionLevel, ReactNode> = {
  manual: <LevelManualGlyph size={14} style={{ color: 'var(--dim)' }} />,
  auto: <LevelAutoGlyph size={14} style={{ color: 'var(--text)' }} />,
  skip: <LevelSkipGlyph size={14} style={{ color: 'var(--accent)' }} />,
};

const ROWS: { level: PermissionLevel; sub: string }[] = [
  {
    level: 'manual',
    sub: 'Asks before it changes anything on this computer, and before it reaches anything off it.',
  },
  {
    level: 'auto',
    sub: 'Reviews every command and runs the safe ones. Changes files without asking. Still asks the first time it reaches a website or a connector.',
  },
  {
    level: 'skip',
    sub: 'Nothing asks that can be answered inside a conversation.',
  },
];

const FLOOR =
  "Some things ask at every level: protected folders and keys, Hearthscale's own files, an app's own request, and anything asked outside a conversation.";

const UNFENCED =
  "Shell commands are not fenced on this computer — protected folders and Hearthscale's own files are held for file tools, not for a command, and at Auto the review is the only thing that reads a command before it runs.";

export interface PermissionLevelControlProps {
  scope: 'global' | 'app';
  /** `null` is an app with no level of its own; it follows the global one. */
  level: PermissionLevel | null;
  /** The level the mark draws: an app's own, or the global one it follows. */
  inForce: PermissionLevel;
  onChange: (level: PermissionLevel | null) => void;
  /** Whether the machine fences a shell command's writes and network. */
  sandboxEnforced: boolean;
  /**
   * Which way the menu opens, and with it which edge it lines up on: a
   * control at the right of a scrolling page drops down, and one at the
   * left of a window's foot rises.
   */
  dir?: 'down' | 'up';
  /** Three rows and nothing else: no follow row, no words under a row, no
   *  foot lines. The check sits on the level in force. */
  plain?: boolean;
}

/** The level's mark and the menu that sets it. @category Settings */
export function PermissionLevelControl({
  scope,
  level,
  inForce,
  onChange,
  sandboxEnforced,
  dir = 'down',
  plain = false,
}: PermissionLevelControlProps) {
  // The menu is drawn at the shell root, not beside the mark: a composer
  // frosts its own panel, and a backdrop filter inside another one has
  // nothing behind it to frost.
  const [menu, setMenu] = useState<{ anchor: MenuAnchor; root: Element } | null>(null);
  const pick = (next: PermissionLevel | null) => {
    setMenu(null);
    onChange(next);
  };
  return (
    <span style={{ flex: 'none' }}>
      <span
        className="hs-glassbtn"
        onClick={(e) =>
          setMenu(
            menu
              ? null
              : { anchor: anchorFrom('level', e), root: e.currentTarget.closest('.hs-shell')! },
          )
        }
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minWidth: 30,
          height: 26,
          padding: '0 8px',
          cursor: 'pointer',
          userSelect: 'none',
        }}
      >
        {MARKS[inForce]}
      </span>
      {menu &&
        createPortal(
          <MenuSurface
            anchor={menu.anchor}
            align={dir === 'down' ? 'right' : 'left'}
            dir={dir}
            minWidth={plain ? 160 : 288}
            maxWidth={plain ? 160 : 288}
            onDismiss={() => setMenu(null)}
          >
            {scope === 'app' && !plain && (
              <MItem
                label="Follow the global level"
                sub="Uses whatever is set above for every app."
                checked={level === null}
                onClick={() => pick(null)}
              />
            )}
            {ROWS.map((row) => (
              <MItem
                key={row.level}
                icon={MARKS[row.level]}
                label={PERMISSION_LEVEL_LABELS[row.level]}
                {...(plain ? {} : { sub: row.sub })}
                checked={row.level === (plain ? inForce : level)}
                onClick={() => pick(row.level)}
              />
            ))}
            {!plain && <MSection note={FLOOR}>Always</MSection>}
            {!plain && !sandboxEnforced && <MSection note={UNFENCED}>This computer</MSection>}
          </MenuSurface>,
          menu.root,
        )}
    </span>
  );
}
