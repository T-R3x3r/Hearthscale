/**
 * The permission level as one control: the mark and the name of the level
 * in force, and a menu that sets it. A `global` scope offers the three
 * levels; an `app` scope offers them under *Follow the global level*, which
 * is what `null` means. The two foot lines travel with the control, so the
 * floor and the unfenced-shell consequence are stated wherever the level is
 * set. A `plain` control offers the three levels alone, with no follow row
 * and no foot lines: a composer's menu, where the level is switched.
 */
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDownGlyph,
  LevelAutoGlyph,
  LevelManualGlyph,
  LevelSkipGlyph,
} from './shell-icons.js';
import { anchorFrom, MenuSurface, MItem, MSection, type MenuAnchor } from './ShellMenu.js';

export type PermissionLevel = 'manual' | 'auto' | 'skip';

/** The words the menu prints, for a surface that names a level beside the
 *  control. */
export const PERMISSION_LEVEL_LABELS: Record<PermissionLevel, string> = {
  manual: 'Supervised',
  auto: 'Auto',
  skip: 'Full access',
};

/** The marks take the surrounding ink, so a level is never a colour. */
const MARKS: Record<PermissionLevel, ReactNode> = {
  manual: <LevelManualGlyph size={14} />,
  auto: <LevelAutoGlyph size={14} />,
  skip: <LevelSkipGlyph size={14} />,
};

const ROWS: { level: PermissionLevel; sub: string }[] = [
  { level: 'manual', sub: 'Asks before commands and file changes.' },
  { level: 'auto', sub: 'Runs safe commands and edits, asks for the rest.' },
  { level: 'skip', sub: 'Runs commands and edits without asking.' },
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
  /** The three levels and nothing else: no follow row and no foot lines.
   *  The check sits on the level in force. */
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
  // The control reads as text until it is pressed: the glass plate is drawn
  // only while its menu is open.
  return (
    <span style={{ flex: 'none' }}>
      <span
        className={menu ? 'hs-glassbtn' : 'hs-hovink'}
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
          gap: 6,
          height: 26,
          padding: '0 8px',
          borderRadius: 'var(--r-row)',
          fontSize: 'var(--fs-body)',
          color: menu ? 'var(--text)' : 'var(--mut)',
          cursor: 'pointer',
          userSelect: 'none',
        }}
      >
        {MARKS[inForce]}
        <span>{PERMISSION_LEVEL_LABELS[inForce]}</span>
        <ChevronDownGlyph size={11} style={{ color: 'var(--dim)' }} />
      </span>
      {menu &&
        createPortal(
          <MenuSurface
            anchor={menu.anchor}
            align={dir === 'down' ? 'right' : 'left'}
            dir={dir}
            minWidth={330}
            maxWidth={330}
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
                sub={row.sub}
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
