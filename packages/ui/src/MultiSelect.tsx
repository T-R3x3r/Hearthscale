import { useState } from 'react';
import { OverlayScroll } from './OverlayScroll.js';
import { SettingsSearch } from './settings.js';
import { ChevronDownGlyph } from './shell-icons.js';
import { anchorFrom, MenuSurface, MItem, spaces, type MenuAnchor } from './ShellMenu.js';

/** The most values named in the button before it counts them. */
const NAMED_MOST = 2;

/** The menu's width beside a long list of names. */
const MENU_WIDTH = spaces(62.5);

export interface MultiSelectProps {
  /** What the choice is of, as a person reads it: `Languages`. */
  label: string;
  /** The values to offer, in their order. */
  options: string[];
  labelOf: (value: string) => string;
  picked: string[];
  onPick: (picked: string[]) => void;
  searchWords: string;
  /** The word of several values in the button: `languages`. */
  countWord: string;
  onOpen?: () => void;
  align?: 'auto' | 'left' | 'right';
  /** The words of having none chosen, which the menu then offers. Without them,
   *  the last value stays chosen. */
  all?: string;
}

/**
 * A choice of several values: a select whose menu holds the shell's search field
 * and a check beside each value it keeps open for the next one.
 * @category Settings
 */
export function MultiSelect({
  label,
  options,
  labelOf,
  picked,
  onPick,
  searchWords,
  countWord,
  onOpen,
  align,
  all,
}: MultiSelectProps) {
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const shown = [...picked, ...options.filter((value) => !picked.includes(value))].filter(
    (value) => !needle || value.includes(needle) || labelOf(value).toLowerCase().includes(needle),
  );
  const toggle = (value: string) => {
    if (!picked.includes(value)) onPick([...picked, value]);
    else if (all !== undefined || picked.length > 1) onPick(picked.filter((one) => one !== value));
  };
  const words =
    picked.length === 0
      ? all
      : picked.length > NAMED_MOST
        ? `${picked.length} ${countWord}`
        : picked.map(labelOf).join(', ');
  return (
    <span className="hs-select-wrap">
      <button
        type="button"
        className="hs-glassbtn hs-hovink hs-inktext hs-select"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        data-open={anchor ? 'true' : 'false'}
        onClick={(e) => {
          const next = anchorFrom(label, e);
          if (!anchor) onOpen?.();
          setAnchor(anchor ? null : next);
          setSearch('');
        }}
      >
        <span className="hs-select-label">{words}</span>
        <ChevronDownGlyph size={11} />
      </button>
      {anchor && (
        <MenuSurface
          keyboard
          anchor={anchor}
          {...(align && { align })}
          minWidth={MENU_WIDTH}
          maxWidth={MENU_WIDTH}
          onDismiss={() => setAnchor(null)}
        >
          <div className="hs-multi-select-menu">
            <div className="hs-menu-search">
              <SettingsSearch value={search} placeholder={searchWords} onChange={setSearch} />
            </div>
            <OverlayScroll className="hs-scroll hs-multi-select-list">
              {all !== undefined && !needle && (
                <MItem label={all} checked={picked.length === 0} onClick={() => onPick([])} />
              )}
              {shown.map((value) => (
                <MItem
                  key={value}
                  label={labelOf(value)}
                  checked={picked.includes(value)}
                  onClick={() => toggle(value)}
                />
              ))}
            </OverlayScroll>
          </div>
        </MenuSurface>
      )}
    </span>
  );
}
