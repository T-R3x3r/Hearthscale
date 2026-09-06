/**
 * The permission level as one control: the mark of the level in force, and
 * a menu that sets it. A `global` scope offers the three levels; an `app`
 * scope offers them under *Follow the global level*, which is what `null`
 * means. The two foot lines travel with the control, so the floor and the
 * unfenced-shell consequence are stated wherever the level is set.
 */
import { useState, type ReactNode } from 'react';
import { LevelAutoGlyph, LevelManualGlyph, LevelSkipGlyph } from './shell-icons.js';
import { MenuSurface, MItem, MSection, type MenuAnchor } from './ShellMenu.js';

export type PermissionLevel = 'manual' | 'auto' | 'skip';

/** The words the menu prints, for a surface that names a level beside the
 *  control. */
export const PERMISSION_LEVEL_LABELS: Record<PermissionLevel, string> = {
  manual: 'Manual',
  auto: 'Auto',
  skip: 'Skip all',
};

const ROWS: { level: PermissionLevel; sub: string; mark: ReactNode }[] = [
  {
    level: 'manual',
    sub: 'Asks before it changes anything on this computer, and before it reaches anything off it.',
    mark: <LevelManualGlyph size={14} style={{ color: 'var(--dim)' }} />,
  },
  {
    level: 'auto',
    sub: 'Reviews every command and runs the safe ones. Changes files without asking. Still asks the first time it reaches a website or a connector.',
    mark: <LevelAutoGlyph size={14} style={{ color: 'var(--text)' }} />,
  },
  {
    level: 'skip',
    sub: 'Nothing asks that can be answered inside a conversation.',
    mark: <LevelSkipGlyph size={14} style={{ color: 'var(--accent)' }} />,
  },
];

const FLOOR =
  "Some things ask at every level: protected folders and keys, Hearthscale's own files, an app's own request, and anything asked outside a conversation.";

const UNFENCED =
  "Shell commands are not fenced on this computer — protected folders and Hearthscale's own files are held for file tools, not for a command, and at Auto the review is the only thing that reads a command before it runs.";

/** Directly under the mark, whose wrapper is the positioned ancestor. */
const UNDER: MenuAnchor = { key: 'level', left: 0, top: 30, right: 0, bottom: 0, closing: false };

export interface PermissionLevelControlProps {
  scope: 'global' | 'app';
  /** `null` is an app with no level of its own; it follows the global one. */
  level: PermissionLevel | null;
  onChange: (level: PermissionLevel | null) => void;
  /** Whether the machine fences a shell command's writes and network. */
  sandboxEnforced: boolean;
}

/** The level's mark and the menu that sets it. @category Settings */
export function PermissionLevelControl({
  scope,
  level,
  onChange,
  sandboxEnforced,
}: PermissionLevelControlProps) {
  const [open, setOpen] = useState(false);
  const current = ROWS.find((row) => row.level === level);
  const pick = (next: PermissionLevel | null) => {
    setOpen(false);
    onChange(next);
  };
  return (
    <span style={{ position: 'relative', flex: 'none' }}>
      <span
        className="hs-glassbtn hs-hovink"
        onClick={() => setOpen((shown) => !shown)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minWidth: 30,
          height: 26,
          padding: '0 8px',
          borderRadius: 8,
          fontSize: 11.5,
          color: 'var(--dim)',
          cursor: 'pointer',
          userSelect: 'none',
        }}
      >
        {current ? current.mark : 'Global'}
      </span>
      {open && (
        <MenuSurface anchor={UNDER} align="right" minWidth={288} onDismiss={() => setOpen(false)}>
          {scope === 'app' && (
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
              icon={row.mark}
              label={PERMISSION_LEVEL_LABELS[row.level]}
              sub={row.sub}
              checked={row.level === level}
              onClick={() => pick(row.level)}
            />
          ))}
          <MSection note={FLOOR}>Always</MSection>
          {!sandboxEnforced && <MSection note={UNFENCED}>This computer</MSection>}
        </MenuSurface>
      )}
    </span>
  );
}
