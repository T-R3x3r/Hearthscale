/**
 * The settings surface's row vocabulary: section labels and nav rows for
 * the settings sidebar, and the title, toggle and info rows of a
 * settings page. Presentation lives in the design system stylesheet.
 */
import {
  createContext,
  useContext,
  useLayoutEffect,
  useEffect,
  useState,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { Chip } from './Chip.js';
import {
  ChevronDownGlyph,
  ChevronRightGlyph,
  CloseGlyph,
  HelpGlyph,
  SearchGlyph,
} from './shell-icons.js';
import { pressOnKey } from './press.js';
import {
  anchorFrom,
  MenuSurface,
  MItem,
  spaces,
  useFloatingTips,
  type MenuAnchor,
  type SpaceLength,
} from './ShellMenu.js';
import { Toggle } from './Toggle.js';

/** A settings navigation group label. @category Settings */
export function NavHeader({ children, first }: { children: ReactNode; first?: boolean }) {
  return (
    <span className="hs-navhead" data-first={first ? 'true' : 'false'}>
      {children}
    </span>
  );
}

/** One nav row: an icon and a name, a button the keyboard reaches and
 *  presses with Enter or Space; `selected` paints the plate. @category Settings */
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
      role="button"
      tabIndex={0}
      aria-current={selected ? 'page' : undefined}
      onClick={onClick}
      onKeyDown={pressOnKey}
    >
      <span className="hs-nav-icon">{icon}</span>
      {name}
    </div>
  );
}

/** One press of the collapsed settings nav: a mark alone, whose name
 *  floats beside it on hover, over the rail that clips anything wider
 *  than itself. @category Settings */
export function NavRailItem({
  icon,
  name,
  selected = false,
  onClick,
}: {
  icon: ReactNode;
  name: string;
  selected?: boolean;
  onClick: () => void;
}) {
  const { hover, tip } = useFloatingTips('right')('name', name);
  return (
    <button
      type="button"
      aria-label={name}
      className={`hs-nav-rail-press ${selected ? 'hs-boxact' : 'hs-hovbox'} hs-nav-rail-item`}
      data-sel={selected ? 'true' : 'false'}
      onClick={onClick}
      {...hover}
    >
      {icon}
      {tip}
    </button>
  );
}

/** A page's title. @category Settings */
export function SettingsTitle({ title }: { title: string }) {
  return <span className="hs-settings-title">{title}</span>;
}

/** One settings group, with a single border around its rows. @category Settings */
export function SettingsCard({ children }: { children: ReactNode }) {
  return <div className="hs-settings-card">{children}</div>;
}

/** Several cards under one section, one for each thing it lists.
 *  @category Settings */
export function SettingsCards({ children }: { children: ReactNode }) {
  return <div className="hs-settings-cards">{children}</div>;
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
  action,
}: {
  plate: ReactNode;
  name: string;
  sub?: ReactNode;
  /** A control at the header's far end, such as the page's on/off switch. */
  action?: ReactNode;
}) {
  return (
    <div className="hs-sethead">
      <span className="hs-settings-mark">{plate}</span>
      <span className="hs-settings-heading">
        <span className="hs-settings-name">{name}</span>
        {sub !== undefined && <span className="hs-settings-sub">{sub}</span>}
      </span>
      {action && <span className="hs-sethead-action">{action}</span>}
    </div>
  );
}

/** A muted heading above a settings card. @category Settings */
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
  const { hover, tip } = useFloatingTips()('help', text);
  const inner = (
    <>
      <HelpGlyph size={13} />
      {tip}
    </>
  );
  return onOpen ? (
    <button type="button" className="hs-help-button" onClick={onOpen} {...hover}>
      {inner}
    </button>
  ) : (
    <span className="hs-help-mark" {...hover}>
      {inner}
    </span>
  );
}

/** The settings surface's search field: the shell's address-field recipe,
 *  whose placeholder sits centred and slides left on focus. @category Settings */
export function SettingsSearch({
  value,
  placeholder,
  onChange,
  autoFocus,
}: {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <label className="hs-url hs-settings-search">
      <SearchGlyph size={12} />
      <input
        className="hs-in hs-urlin"
        aria-label={placeholder}
        placeholder={placeholder}
        spellCheck={false}
        value={value}
        {...(autoFocus && { autoFocus: true })}
        onChange={(e) => onChange(e.target.value)}
      />
      <span aria-hidden="true" className="hs-urlph hs-ph-icon">
        {placeholder}
      </span>
    </label>
  );
}

/** A picker on the shell's own menu, in place of a native select.
 *  @category Settings */
export function SettingsSelect<T extends string>({
  value,
  options,
  onPick,
  minWidth = spaces(45),
  menuHeight,
  menuWidth,
  placeholder,
  disabled,
  label,
  note,
}: {
  value: T;
  /** `disabled` keeps an entry visible and inert, so the reason it cannot
   *  be picked is readable where the pick is made. */
  options: { value: T; label: string; sub?: string; trailing?: ReactNode; disabled?: boolean }[];
  onPick: (value: T) => void;
  /** The menu's least width. */
  minWidth?: SpaceLength;
  /** Caps the menu of a long list, which then scrolls. */
  menuHeight?: SpaceLength;
  /** Caps the menu of rows whose sub lines carry prose, which then wraps. */
  menuWidth?: SpaceLength;
  placeholder?: string;
  disabled?: boolean;
  label?: string;
  /** Quiet words at the button's end, which give way before the row grows. */
  note?: string | undefined;
}) {
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const current = options.find((o) => o.value === value);
  return (
    <span className="hs-select-wrap">
      <button
        type="button"
        className="hs-glassbtn hs-hovink hs-inktext hs-select"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        disabled={disabled}
        data-open={anchor ? 'true' : 'false'}
        onClick={(e) => {
          const next = anchorFrom('select', e);
          setAnchor((current) => (current ? null : next));
        }}
      >
        <span className="hs-select-label">{current?.label ?? (value || placeholder)}</span>
        {note && <span className="hs-select-note">{note}</span>}
        <ChevronDownGlyph size={11} />
      </button>
      {anchor && (
        <MenuSurface
          keyboard
          anchor={anchor}
          onDismiss={() => setAnchor(null)}
          minWidth={minWidth}
          {...(menuHeight !== undefined && { maxHeight: menuHeight })}
          {...(menuWidth !== undefined && { maxWidth: menuWidth })}
        >
          {options.map((option) => (
            <MItem
              key={option.value}
              label={option.label}
              {...(option.sub && { sub: option.sub })}
              {...(option.trailing && { trailing: option.trailing })}
              {...(option.disabled && { disabled: true })}
              checked={option.value === value}
              onClick={() => {
                anchor.element.focus();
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

/** A labelled row with a toggle at its end. @category Settings */
export function ToggleRow({
  id,
  mark,
  title,
  sub,
  help,
  actions,
  on,
  onFlip,
}: {
  id?: string;
  /** What stands at the start of the row, such as a model's logo. */
  mark?: ReactNode;
  title: string;
  /** Only where the label cannot carry the meaning on its own. */
  sub?: string;
  /** An explanation behind a question mark, for the same case. */
  help?: string;
  /** Presses on what the switch governs, beside it. */
  actions?: ReactNode;
  on: boolean;
  onFlip?: () => void;
}) {
  const docs = useContext(SettingsDocs);
  const open = id ? docs(id) : undefined;
  return (
    <div className="hs-setrow hs-toggle-row" data-row={id}>
      {mark && <span className="hs-row-mark">{mark}</span>}
      <span className="hs-setting-label">
        <span className="hs-setting-label-line">
          <span className="hs-setting-title">{title}</span>
          {help && <HelpTip text={help} {...(open && { onOpen: open })} />}
        </span>
        {sub && <span className="hs-setting-sub">{sub}</span>}
      </span>
      {actions && <SettingControls>{actions}</SettingControls>}
      <Toggle
        checked={on}
        aria-label={title}
        disabled={!onFlip}
        {...(onFlip && { onChange: onFlip })}
      />
    </div>
  );
}

/** Where a row's question mark leads: the documentation of the row, by
 *  its `id`, when the page on screen documents it. @category Settings */
export const SettingsDocs = createContext<(row: string) => (() => void) | undefined>(
  () => undefined,
);

/** Several things at the end of a row, such as a press beside a picker or a
 *  status. A press on what a row names sits here, not in a row of its own.
 *  @category Settings */
export function SettingControls({ children }: { children: ReactNode }) {
  return <span className="hs-setting-controls">{children}</span>;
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
  const docs = useContext(SettingsDocs);
  const open = helpOpen ?? (id ? docs(id) : undefined);
  return (
    <div className="hs-setrow hs-info-row" data-row={id}>
      <span className="hs-setting-label">
        <span className="hs-setting-label-line">
          <span className="hs-setting-title">{title}</span>
          {help && <HelpTip text={help} {...(open && { onOpen: open })} />}
        </span>
        {sub && <span className="hs-setting-sub">{sub}</span>}
      </span>
      <span className="hs-setting-value">{value}</span>
    </div>
  );
}

/** A row that opens a page of its own: a mark, a title with a line under
 *  it, a value, and a chevron. The whole row is the press. @category Settings */
export function LinkRow({
  id,
  mark,
  title,
  sub,
  value,
  onOpen,
}: {
  id?: string;
  /** The subject's own mark, such as a connector's icon. */
  mark?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  /** A short state at the row's end, such as "Connected". */
  value?: ReactNode;
  onOpen: () => void;
}) {
  return (
    <button type="button" className="hs-setrow hs-link-row" data-row={id} onClick={onOpen}>
      {mark && <span className="hs-row-mark">{mark}</span>}
      <span className="hs-setting-label">
        <span className="hs-setting-title">{title}</span>
        {sub && <span className="hs-setting-sub">{sub}</span>}
      </span>
      {value !== undefined && <span className="hs-setting-value">{value}</span>}
      <ChevronRightGlyph size={13} className="hs-link-row-chevron" />
    </button>
  );
}

/** A row of a list the page manages: a mark, a title with a line under
 *  it, and the actions on the row, such as Edit and Delete. @category Settings */
export function ListRow({
  id,
  role,
  mark,
  title,
  sub,
  actions,
}: {
  id?: string;
  /** A class naming what the row is, such as `hs-grantrow`, which the
   *  theme's guard keeps visible. */
  role?: string;
  mark?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className={`hs-setrow hs-list-row${role ? ` ${role}` : ''}`} data-row={id}>
      {mark && <span className="hs-row-mark">{mark}</span>}
      <span className="hs-setting-label">
        <span className="hs-setting-title">{title}</span>
        {sub && <span className="hs-setting-sub">{sub}</span>}
      </span>
      {actions && <span className="hs-list-row-actions">{actions}</span>}
    </div>
  );
}

/** A row that holds a list of short entries: a field that adds one, and a chip
 *  for each, with a press that takes it away. @category Settings */
export function ListSettingRow({
  id,
  title,
  help,
  placeholder,
  entries,
  onChange,
}: {
  id?: string;
  title: string;
  help?: string;
  placeholder?: string;
  entries: string[];
  onChange: (entries: string[]) => void;
}) {
  const [draft, setDraft] = useState('');
  // What was last asked for, so an entry added before the answer keeps the others.
  const [held, setHeld] = useState(entries);
  useEffect(() => setHeld(entries), [entries]);
  const change = (next: string[]) => {
    setHeld(next);
    onChange(next);
  };
  const add = () => {
    const added = draft
      .split(/[\n;]/)
      .map((entry) => entry.trim())
      .filter((entry) => entry !== '' && !held.includes(entry));
    setDraft('');
    if (added.length > 0) change([...held, ...added]);
  };
  return (
    <div className="hs-setrow hs-list-setting" data-row={id}>
      <span className="hs-list-setting-line">
        <span className="hs-setting-label-line">
          <span className="hs-setting-title">{title}</span>
          {help && <HelpTip text={help} />}
        </span>
        <input
          className="hs-in hs-settings-input hs-list-setting-input"
          aria-label={title}
          value={draft}
          {...(placeholder && { placeholder })}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === 'Enter') add();
          }}
        />
      </span>
      {held.length > 0 && (
        <span className="hs-list-setting-chips">
          {held.map((entry) => (
            <Chip
              key={entry}
              title={`Remove ${entry}`}
              icon={<CloseGlyph size={10} />}
              onClick={() => change(held.filter((other) => other !== entry))}
            >
              {entry}
            </Chip>
          ))}
        </span>
      )}
    </div>
  );
}

/** A row of an information table: a label and a value, the value wrapping
 *  inside its column however long it is. @category Settings */
export function FactRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="hs-setrow hs-fact-row">
      <span className="hs-fact-label">{label}</span>
      <span className="hs-fact-value">{value}</span>
    </div>
  );
}

/** A glass action button on a settings page; `strong` is the primary. @category Settings */
export function SettingsButton({
  label,
  children,
  type = 'button',
  icon,
  trailingIcon,
  strong,
  danger,
  onClick,
  disabled,
  tip,
}: {
  label?: string;
  children?: ReactNode;
  type?: 'button' | 'submit' | 'reset';
  /** A mark before the label; every destructive action carries one. */
  icon?: ReactNode;
  trailingIcon?: ReactNode;
  strong?: boolean;
  /** Painted in the destructive colour. */
  danger?: boolean;
  disabled?: boolean;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  /** Shown on hover: why the button is disabled, or what it needs. */
  tip?: string;
}) {
  const { hover, tip: floating } = useFloatingTips()('button', tip);
  const button = (
    <button
      type={type}
      className={`hs-glassbtn hs-settings-button ${danger ? 'hs-inkbad' : 'hs-inktext'}${strong ? ' hs-hovink' : ''}`}
      disabled={disabled}
      onClick={onClick}
      data-strong={strong ? 'true' : 'false'}
      data-danger={danger ? 'true' : 'false'}
    >
      {icon}
      {label ?? children}
      {trailingIcon}
    </button>
  );
  return tip ? (
    <span tabIndex={disabled ? 0 : undefined} aria-label={tip} {...hover}>
      {button}
      {floating}
    </span>
  ) : (
    button
  );
}

/** A line of words on a settings page, in a card or on its own: what an
 *  empty list holds, or with `tone="bad"` a request that failed, read out
 *  as an alert. @category Settings */
export function SettingsNote({
  id,
  tone,
  children,
}: {
  id?: string;
  tone?: 'bad';
  children: ReactNode;
}) {
  return tone === 'bad' ? (
    <p className="hs-settings-note hs-model-error" role="alert" data-row={id}>
      {children}
    </p>
  ) : (
    <div className="hs-settings-note" data-row={id}>
      {children}
    </div>
  );
}

/** The presses of a settings card, in one row at its foot. @category Settings */
export function SettingsActions({ children }: { children: ReactNode }) {
  return <div className="hs-setrow hs-settings-actions">{children}</div>;
}

/** Categories of one page with arrow-key navigation. @category Settings */
export function SettingsTabs<T extends string>({
  label,
  value,
  tabs,
  onPick,
  panelRef,
}: {
  /** The name of the row of tabs, for assistive technology. */
  label: string;
  value: T;
  tabs: { value: T; label: string }[];
  onPick: (value: T) => void;
  /** Starts the linked scroll panel at its heading when the category changes. */
  panelRef?: RefObject<HTMLElement | null>;
}) {
  useLayoutEffect(() => {
    if (panelRef?.current) panelRef.current.scrollTop = 0;
  }, [value, panelRef]);
  return (
    <div className="hs-settings-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab, index) => (
        <button
          key={tab.value}
          type="button"
          className={
            value === tab.value ? 'hs-glassbtn hs-hovink hs-inktext' : 'hs-hovbox-ink hs-inkmut'
          }
          role="tab"
          aria-selected={value === tab.value}
          tabIndex={value === tab.value ? 0 : -1}
          onClick={() => onPick(tab.value)}
          onKeyDown={(event) => {
            const next =
              event.key === 'ArrowRight'
                ? (index + 1) % tabs.length
                : event.key === 'ArrowLeft'
                  ? (index + tabs.length - 1) % tabs.length
                  : event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? tabs.length - 1
                      : null;
            if (next === null) return;
            event.preventDefault();
            onPick(tabs[next]!.value);
            (
              event.currentTarget.parentElement?.children[next] as HTMLButtonElement | undefined
            )?.focus();
          }}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
