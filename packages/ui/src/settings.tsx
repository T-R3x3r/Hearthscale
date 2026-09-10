/**
 * The settings surface's row vocabulary: section labels and nav rows for
 * the settings sidebar, and the title, toggle, info and chip rows of a
 * settings page. Presentation lives in the design system stylesheet.
 */
import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { HelpGlyph, ChevronDownGlyph, SearchGlyph } from './shell-icons.js';
import { MenuSurface, MItem, Tip, type MenuAnchor } from './ShellMenu.js';

/** A section label in the settings nav: the group's own mark, then its
 *  words. @category Settings */
export function NavHeader({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="hs-navhead">
      <span className="hs-nav-icon">{icon}</span>
      {children}
    </span>
  );
}

/** One nav row: an icon and a name; `selected` paints the plate. @category Settings */
export function NavRow({
  icon,
  name,
  selected,
  onClick,
}: {
  icon: ReactNode;
  name: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <div
      className="hs-mitem hs-hovbox-ink hs-inkmut hs-navrow"
      data-sel={selected ? 'true' : 'false'}
      onClick={onClick}
    >
      <span className="hs-nav-icon">{icon}</span>
      {name}
    </div>
  );
}

/** A page's title. @category Settings */
export function SettingsTitle({ title }: { title: string }) {
  return <span className="hs-settings-title">{title}</span>;
}

/** A detail page's lockup: the page's mark beside its name, and a second
 *  line under the name where the page has one. Both lines are clamped to
 *  one line, so the header's height is `max(plate, 22)` without a `sub`
 *  and `max(plate, 41)` with one, whatever the strings are, and every page
 *  in a list starts its first row at the same height. @category Settings */
export function SettingsHeader({
  plate,
  name,
  sub,
}: {
  plate: ReactNode;
  name: string;
  sub?: ReactNode;
}) {
  return (
    <div className="hs-sethead">
      <span className="hs-settings-mark">{plate}</span>
      <span className="hs-settings-heading">
        <span className="hs-settings-name">{name}</span>
        {sub !== undefined && <span className="hs-settings-sub">{sub}</span>}
      </span>
    </div>
  );
}

/** A section heading inside a page, with the rule that separates it from
 *  the section above. `action` sits at its end, on the heading's line.
 *  @category Settings */
export function SettingsSection({
  children,
  first,
  action,
}: {
  children: ReactNode;
  first?: boolean;
  action?: ReactNode;
}) {
  return (
    <div className="hs-settings-section" data-first={first ? 'true' : 'false'}>
      <span>{children}</span>
      {action && <span className="hs-settings-section-action">{action}</span>}
    </div>
  );
}

/** A question mark whose tip carries an explanation a label cannot. Used
 *  where the row's name genuinely does not say enough. `onOpen` makes the
 *  mark a button that takes the reader to the depth behind the tip; the
 *  package never opens a URL itself. @category Settings */
export function HelpTip({ text, onOpen }: { text: string; onOpen?: () => void }) {
  const mark = (
    <>
      <HelpGlyph size={13} />
      <Tip
        style={{ top: 20, left: -8, whiteSpace: 'normal', width: 'max-content', maxWidth: 340 }}
        title={text}
      />
    </>
  );
  return onOpen ? (
    <button type="button" className="hs-tipwrap hs-help-button" onClick={onOpen}>
      {mark}
    </button>
  ) : (
    <span className="hs-tipwrap hs-help-mark">{mark}</span>
  );
}

/** The settings surface's search field: the shell's address-field recipe,
 *  whose placeholder sits centred and slides left on focus. @category Settings */
export function SettingsSearch({
  value,
  placeholder,
  onChange,
  style,
}: {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  style?: CSSProperties;
}) {
  return (
    <span className="hs-url hs-settings-search" style={style}>
      <SearchGlyph size={12} style={{ color: 'var(--dim)', flex: 'none' }} />
      <input
        className="hs-in hs-urlin"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <span className="hs-urlph hs-ph-icon">{placeholder}</span>
    </span>
  );
}

/** A picker on the shell's own menu, in place of a native select.
 *  @category Settings */
export function SettingsSelect<T extends string>({
  value,
  options,
  onPick,
  minWidth = 180,
}: {
  value: T;
  /** `disabled` keeps an entry visible and inert, so the reason it cannot
   *  be picked is readable where the pick is made. */
  options: { value: T; label: string; sub?: string; disabled?: boolean }[];
  onPick: (value: T) => void;
  minWidth?: number;
}) {
  const control = useRef<HTMLSpanElement>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const current = options.find((o) => o.value === value);
  return (
    <span className="hs-select-wrap">
      <span
        className="hs-glassbtn hs-hovink hs-inktext hs-select"
        ref={control}
        data-open={anchor ? 'true' : 'false'}
        onClick={() =>
          setAnchor((current) =>
            current
              ? null
              : {
                  key: 'select',
                  left: 0,
                  top: control.current!.getBoundingClientRect().height + 4,
                  right: 0,
                  bottom: 0,
                  closing: false,
                },
          )
        }
      >
        {current?.label ?? value}
        <ChevronDownGlyph size={11} style={{ color: 'var(--dim)', flex: 'none' }} />
      </span>
      {anchor && (
        <MenuSurface anchor={anchor} onDismiss={() => setAnchor(null)} minWidth={minWidth}>
          {options.map((option) => (
            <MItem
              key={option.value}
              label={option.label}
              {...(option.sub && { sub: option.sub })}
              {...(option.disabled && { disabled: true })}
              checked={option.value === value}
              onClick={() => {
                setAnchor(null);
                onPick(option.value);
              }}
            />
          ))}
        </MenuSurface>
      )}
    </span>
  );
}

/** The shell's switch: the settings surface's toggle, on its own, for a row
 *  whose shape is not a settings row. Without `onFlip` it is inert.
 *  @category Settings */
export function ShellToggle({
  on,
  label,
  onFlip,
}: {
  on: boolean;
  /** What the switch turns, where nothing beside it says so. */
  label?: string;
  onFlip?: () => void;
}) {
  return (
    <span
      className="hs-tog"
      role="switch"
      aria-checked={on}
      {...(label && { 'aria-label': label })}
      data-on={on ? 'true' : 'false'}
      onClick={onFlip}
      style={onFlip ? undefined : { pointerEvents: 'none' }}
    >
      <i />
    </span>
  );
}

/** A labelled row with a toggle at its end. `comingSoon` dims the row and
 *  disarms the toggle: a designed control with nothing behind it yet.
 *  @category Settings */
export function ToggleRow({
  id,
  title,
  sub,
  help,
  on,
  onFlip,
  comingSoon,
}: {
  id?: string;
  title: string;
  /** Only where the label cannot carry the meaning on its own. */
  sub?: string;
  /** An explanation behind a question mark, for the same case. */
  help?: string;
  on: boolean;
  onFlip?: () => void;
  comingSoon?: boolean;
}) {
  return (
    <div
      className="hs-setrow hs-toggle-row"
      data-row={id}
      style={{ opacity: comingSoon ? 0.45 : undefined }}
    >
      <span className="hs-setting-label">
        <span className="hs-setting-label-line">
          <span className="hs-setting-title">{title}</span>
          {help && <HelpTip text={help} />}
        </span>
        {sub && <span className="hs-setting-sub">{sub}</span>}
      </span>
      <ShellToggle on={on} {...(comingSoon ? {} : { onFlip })} />
    </div>
  );
}

/** A labelled row with a value at its end. @category Settings */
export function InfoRow({
  id,
  title,
  sub,
  help,
  helpOpen,
  value,
}: {
  id?: string;
  /** A node where part of the label is itself a control — a version that
   *  opens its release notes. */
  title: ReactNode;
  /** Only where the label cannot carry the meaning on its own. */
  sub?: string;
  /** An explanation behind a question mark, for the same case. */
  help?: string;
  /** The depth behind the question mark, which then takes a click. */
  helpOpen?: () => void;
  value: ReactNode;
}) {
  return (
    <div className="hs-setrow hs-info-row" data-row={id}>
      <span className="hs-setting-label">
        <span className="hs-setting-label-line">
          <span className="hs-setting-title">{title}</span>
          {help && <HelpTip text={help} {...(helpOpen && { onOpen: helpOpen })} />}
        </span>
        {sub && <span className="hs-setting-sub">{sub}</span>}
      </span>
      <span className="hs-setting-value">{value}</span>
    </div>
  );
}

/** A selectable chip; the selected one carries the accent ring. @category Settings */
export function ModeChip({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <span className="hs-chip" onClick={onClick} data-sel={selected ? 'true' : 'false'}>
      {label}
    </span>
  );
}

/** A glass action button on a settings page; `strong` is the primary. @category Settings */
export function SettingsButton({
  label,
  icon,
  strong,
  danger,
  onClick,
}: {
  label: string;
  /** A mark before the label; every destructive action carries one. */
  icon?: ReactNode;
  strong?: boolean;
  /** Painted in the destructive colour. */
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <span
      className={[
        `hs-glassbtn ${danger ? 'hs-inkbad' : 'hs-inktext'}${strong ? ' hs-hovink' : ''}`,
        'hs-settings-button',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={onClick}
      data-strong={strong ? 'true' : 'false'}
      data-danger={danger ? 'true' : 'false'}
    >
      {icon}
      {label}
    </span>
  );
}
