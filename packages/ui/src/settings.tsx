/**
 * The settings surface's row vocabulary: section labels and nav rows for
 * the settings sidebar, and the title, toggle, info and chip rows of a
 * settings page. Presentation lives in the design system stylesheet.
 */
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import { ChevronDownGlyph, ChevronRightGlyph, HelpGlyph, SearchGlyph } from './shell-icons.js';
import { anchorFrom, MenuSurface, MItem, popupRoot, Tip, type MenuAnchor } from './ShellMenu.js';
import { Toggle } from './Toggle.js';

/** A settings navigation group label. @category Settings */
export function NavHeader({ children, first }: { children: ReactNode; first?: boolean }) {
  return (
    <span className="hs-navhead" data-first={first ? 'true' : 'false'}>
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

/** One press of the collapsed settings nav: a mark alone, whose name
 *  floats beside it on hover, over the rail that clips anything wider
 *  than itself. `back` is the glass press that leaves the settings.
 *  @category Settings */
export function NavRailItem({
  icon,
  name,
  selected = false,
  back = false,
  onClick,
}: {
  icon: ReactNode;
  name: string;
  selected?: boolean;
  back?: boolean;
  onClick: () => void;
}) {
  const mark = useRef<HTMLButtonElement>(null);
  const [shown, setShown] = useState(false);
  const look = back
    ? 'hs-glassbtn hs-hovink hs-inktext hs-nav-rail-back'
    : `${selected ? 'hs-boxact' : 'hs-hovbox'} hs-nav-rail-item`;
  return (
    <button
      ref={mark}
      type="button"
      aria-label={name}
      className={`hs-nav-rail-press ${look}`}
      data-sel={selected ? 'true' : 'false'}
      onClick={onClick}
      onMouseEnter={() => setShown(true)}
      onMouseLeave={() => setShown(false)}
    >
      {icon}
      {shown && mark.current && <FloatingTip anchor={mark.current} text={name} placement="right" />}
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
  const mark = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(false);
  const inner = (
    <>
      <HelpGlyph size={13} />
      {shown && mark.current && <FloatingTip anchor={mark.current} text={text} />}
    </>
  );
  const hover = { onMouseEnter: () => setShown(true), onMouseLeave: () => setShown(false) };
  return onOpen ? (
    <button
      ref={mark as RefObject<HTMLButtonElement>}
      type="button"
      className="hs-help-button"
      onClick={onOpen}
      {...hover}
    >
      {inner}
    </button>
  ) : (
    <span ref={mark as RefObject<HTMLSpanElement>} className="hs-help-mark" {...hover}>
      {inner}
    </span>
  );
}

/** The explanation, floated over the shell from the mark: under it and
 *  from its left edge where there is room, or beside it on its right,
 *  else on the other side, and never cut by the box the mark sits in. */
function FloatingTip({
  anchor,
  text,
  placement = 'bottom-start',
}: {
  anchor: HTMLElement;
  text: string;
  placement?: 'bottom-start' | 'right';
}) {
  const floating = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    let live = true;
    const update = () => {
      void computePosition(anchor, floating.current!, {
        placement,
        middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
      }).then(({ x, y }) => {
        if (live) setPos({ left: x, top: y, visibility: 'visible' });
      });
    };
    const cleanup = autoUpdate(anchor, floating.current!, update);
    return () => {
      live = false;
      cleanup();
    };
  }, [anchor, placement]);
  return createPortal(
    <div ref={floating} className="hs-menu-position hs-floating-tip" style={pos}>
      <Tip title={text} />
    </div>,
    popupRoot(anchor),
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
    <label className="hs-url hs-settings-search" style={style}>
      <SearchGlyph size={12} />
      <input
        className="hs-in hs-urlin"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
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
  minWidth = 180,
  menuHeight,
  placeholder,
  disabled,
  label,
}: {
  value: T;
  /** `disabled` keeps an entry visible and inert, so the reason it cannot
   *  be picked is readable where the pick is made. */
  options: { value: T; label: string; sub?: string; trailing?: ReactNode; disabled?: boolean }[];
  onPick: (value: T) => void;
  minWidth?: number;
  /** Caps the menu of a long list, which then scrolls. */
  menuHeight?: number;
  placeholder?: string;
  disabled?: boolean;
  label?: string;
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
        {current?.label ?? (value || placeholder)}
        <ChevronDownGlyph size={11} />
      </button>
      {anchor && (
        <MenuSurface
          keyboard
          anchor={anchor}
          onDismiss={() => setAnchor(null)}
          minWidth={minWidth}
          {...(menuHeight !== undefined && { maxHeight: menuHeight })}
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
  const docs = useContext(SettingsDocs);
  const open = id ? docs(id) : undefined;
  return (
    <div
      className="hs-setrow hs-toggle-row"
      data-row={id}
      data-soon={comingSoon ? 'true' : undefined}
    >
      <span className="hs-setting-label">
        <span className="hs-setting-label-line">
          <span className="hs-setting-title">{title}</span>
          {help && <HelpTip text={help} {...(open && { onOpen: open })} />}
        </span>
        {sub && <span className="hs-setting-sub">{sub}</span>}
      </span>
      <Toggle
        checked={on}
        aria-label={title}
        disabled={comingSoon || !onFlip}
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
  children,
  type = 'button',
  icon,
  trailingIcon,
  strong,
  danger,
  onClick,
  disabled,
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
}) {
  return (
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
}
