/**
 * The permission level as one control: the mark and the name of the level
 * in force, and a menu that sets it. A `global` scope offers Supervised,
 * Auto and Full access. An `app` scope offers them under *Follow the
 * global level*, which is what `null` means, and Bypass all permissions
 * last, which opens its warning before anything changes. A `plain`
 * control offers the three levels alone: a composer's switch, where Bypass
 * all permissions is never chosen. An app at that level shows its name in
 * the error colour with the warning mark, and any other choice lowers it
 * at once. Auto is shown unavailable, with the reason, while no model can
 * review.
 */
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { bypassWarning, type PermissionLevel } from '@hearthscale/contract';
import {
  ChevronDownGlyph,
  LevelAutoGlyph,
  LevelBypassGlyph,
  LevelManualGlyph,
  LevelSkipGlyph,
} from './shell-icons.js';
import { anchorFrom, MenuSurface, MItem, popupRoot, type MenuAnchor } from './ShellMenu.js';
import { ShellConfirm } from './ShellConfirm.js';

/** The words the menu prints, for a surface that names a level beside the
 *  control. */
export const PERMISSION_LEVEL_LABELS: Record<PermissionLevel, string> = {
  manual: 'Supervised',
  auto: 'Auto',
  skip: 'Full access',
  bypass: 'Bypass all permissions',
};

/** The marks take the surrounding ink, so a level is never a colour; only
 *  Bypass all permissions wears the error colour, as a warning. */
const MARKS: Record<PermissionLevel, ReactNode> = {
  manual: <LevelManualGlyph size={14} />,
  auto: <LevelAutoGlyph size={14} />,
  skip: <LevelSkipGlyph size={14} />,
  bypass: <LevelBypassGlyph size={14} />,
};

const ROWS: { level: Exclude<PermissionLevel, 'bypass'>; sub: string }[] = [
  { level: 'manual', sub: 'Asks before commands and file changes.' },
  { level: 'auto', sub: 'Reviews commands and files outside the workspace, never asks.' },
  { level: 'skip', sub: 'Runs everything without asking, inside the sandbox.' },
];

interface CommonProps {
  /** `null` is an app with no level of its own; it follows the global one. */
  level: PermissionLevel | null;
  /** The level the mark draws: an app's own, or the global one it follows. */
  inForce: PermissionLevel;
  onChange: (level: PermissionLevel | null) => void;
  /** Why Auto cannot be chosen now; absent while it can. */
  autoUnavailable?: string;
  /**
   * Which way the menu opens, and with it which edge it lines up on: a
   * control at the right of a scrolling page drops down, and one at the
   * left of a window's foot rises.
   */
  dir?: 'down' | 'up';
}

export type PermissionLevelControlProps = CommonProps &
  (
    | { scope: 'global' }
    | {
        scope: 'app';
        /** The app's name, which the warning names. */
        appName: string;
        /** The three levels and nothing else: no follow row, no Bypass all
         *  permissions. The check sits on the level in force. */
        plain?: boolean;
      }
  );

/** The level's mark and the menu that sets it. @category Settings */
export function PermissionLevelControl(props: PermissionLevelControlProps) {
  const { level, inForce, onChange, autoUnavailable, dir = 'down' } = props;
  const plain = props.scope === 'app' && props.plain === true;
  // The menu is drawn at the shell root, not beside the mark: a composer
  // frosts its own panel, and a backdrop filter inside another one has
  // nothing behind it to frost.
  const [menu, setMenu] = useState<{ anchor: MenuAnchor; root: Element } | null>(null);
  const [warning, setWarning] = useState<Element | null>(null);
  const pick = (next: PermissionLevel | null) => {
    const root = menu?.root ?? null;
    setMenu(null);
    if (next === 'bypass') setWarning(root);
    else onChange(next);
  };
  const warned = props.scope === 'app' ? bypassWarning(props.appName) : null;
  // The control reads as text until it is pressed: the glass plate is drawn
  // only while its menu is open.
  return (
    <span className="hs-level">
      <span
        className={`hs-level-control ${menu ? 'hs-glassbtn' : 'hs-hovink'}`}
        data-open={menu ? 'true' : undefined}
        data-level={inForce}
        onClick={(e) =>
          setMenu(
            menu ? null : { anchor: anchorFrom('level', e), root: popupRoot(e.currentTarget) },
          )
        }
      >
        {MARKS[inForce]}
        <span>{PERMISSION_LEVEL_LABELS[inForce]}</span>
        <ChevronDownGlyph size={11} className="hs-level-chevron" />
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
            {props.scope === 'app' && !plain && (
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
                sub={row.level === 'auto' && autoUnavailable ? autoUnavailable : row.sub}
                disabled={row.level === 'auto' && autoUnavailable !== undefined}
                checked={row.level === (plain ? inForce : level)}
                onClick={() => pick(row.level)}
              />
            ))}
            {props.scope === 'app' && !plain && (
              <MItem
                icon={MARKS.bypass}
                label={PERMISSION_LEVEL_LABELS.bypass}
                sub="No sandbox and no checks: the agent can do anything you can."
                danger
                checked={level === 'bypass'}
                onClick={() => pick('bypass')}
              />
            )}
          </MenuSurface>,
          menu.root,
        )}
      {warning &&
        warned &&
        createPortal(
          <ShellConfirm
            title={warned.title}
            body={warned.body}
            action={PERMISSION_LEVEL_LABELS.bypass}
            onConfirm={() => {
              setWarning(null);
              onChange('bypass');
            }}
            onCancel={() => setWarning(null)}
          />,
          warning,
        )}
    </span>
  );
}
