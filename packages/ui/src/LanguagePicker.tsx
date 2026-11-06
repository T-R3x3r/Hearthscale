import { useState } from 'react';
import { OverlayScroll } from './OverlayScroll.js';
import { languageName } from './SpeechModels.js';
import { SettingsSearch } from './settings.js';
import { ChevronDownGlyph } from './shell-icons.js';
import { anchorFrom, MenuSurface, MItem, type MenuAnchor } from './ShellMenu.js';

/** The most languages named in the button before it counts them. */
const NAMED_MOST = 2;

/** The menu's width beside a long list of names. */
const MENU_WIDTH = 250;

/**
 * A choice of several languages: a select whose menu holds the shell's search
 * field and a check beside each language it keeps open for the next one.
 * @category Settings
 */
export function LanguagePicker({
  languages,
  picked,
  onPick,
  onOpen,
  align = 'auto',
  all,
}: {
  /** The languages to offer, in their order. */
  languages: string[];
  picked: string[];
  onPick: (picked: string[]) => void;
  onOpen?: () => void;
  align?: 'auto' | 'left' | 'right';
  /** The words of having no language chosen, which the menu then offers. Without
   *  them, the last language stays chosen. */
  all?: string;
}) {
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const shown = [...picked, ...languages.filter((code) => !picked.includes(code))].filter(
    (code) => !needle || code.includes(needle) || languageName(code).toLowerCase().includes(needle),
  );
  const toggle = (code: string) => {
    if (!picked.includes(code)) onPick([...picked, code]);
    else if (all !== undefined || picked.length > 1) onPick(picked.filter((one) => one !== code));
  };
  const words =
    picked.length === 0
      ? all
      : picked.length > NAMED_MOST
        ? `${picked.length} languages`
        : picked.map(languageName).join(', ');
  return (
    <span className="hs-select-wrap">
      <button
        type="button"
        className="hs-glassbtn hs-hovink hs-inktext hs-select"
        aria-label="Languages"
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        data-open={anchor ? 'true' : 'false'}
        onClick={(e) => {
          const next = anchorFrom('languages', e);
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
          align={align}
          minWidth={MENU_WIDTH}
          maxWidth={MENU_WIDTH}
          onDismiss={() => setAnchor(null)}
        >
          <div className="hs-language-menu">
            <div className="hs-menu-search">
              <SettingsSearch value={search} placeholder="Search languages" onChange={setSearch} />
            </div>
            <OverlayScroll className="hs-scroll hs-language-list">
              {all !== undefined && !needle && (
                <MItem label={all} checked={picked.length === 0} onClick={() => onPick([])} />
              )}
              {shown.map((code) => (
                <MItem
                  key={code}
                  label={languageName(code)}
                  checked={picked.includes(code)}
                  onClick={() => toggle(code)}
                />
              ))}
            </OverlayScroll>
          </div>
        </MenuSurface>
      )}
    </span>
  );
}
