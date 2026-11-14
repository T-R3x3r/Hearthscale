/**
 * The shell's one popup primitive, two frost levels: hover tips use
 * `--blur-tip`, context menus and pickers `--blur-surface`. Anchors are
 * runtime values measured from the clicked element — the one sanctioned
 * style-hole. A menu that does not take the keyboard closes when the
 * pointer is off its trigger, off the menu and off the way between them
 * (`safeTriangle.ts`). Requires an `.hs-shell` token scope.
 */
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/dom';
import { PopupNest, useSafeTriangle } from './safeTriangle.js';
import { CheckGlyph, ChevronRightGlyph } from './shell-icons.js';

export interface MenuAnchor {
  key: string;
  element: HTMLElement;
}

/** Popups share their dialog's stacking and focus scope without inheriting a scroll container. */
export function popupRoot(anchor: HTMLElement): HTMLElement {
  return anchor.closest<HTMLElement>('.hs-modal, .hs-shell')!;
}

/** Keeps the clicked element as the menu's positioning reference. */
export function anchorFrom(key: string, e: ReactMouseEvent<HTMLElement>): MenuAnchor {
  return {
    key,
    element: e.currentTarget,
  };
}

/** A count of the theme's `--space` unit, the length a menu's sizes take so
 *  that they follow the theme. @category Overlays */
export type SpaceLength = `calc(var(--space) * ${number})`;

/** `n` units of the theme's `--space`. @category Overlays */
export const spaces = (n: number): SpaceLength => `calc(var(--space) * ${n})`;

/** The heavy-frost popup surface a context menu or picker sits on. It is
 *  drawn into the popup root, so no scroll container clips it and no glass
 *  surface it opens from keeps it from frosting what lies behind.
 *  @category Overlays */
export function MenuSurface({
  anchor,
  align = 'auto',
  dir = 'down',
  minWidth = spaces(45),
  maxWidth,
  maxHeight,
  fit = false,
  keyboard = false,
  onDismiss,
  children,
}: {
  anchor: MenuAnchor;
  align?: 'auto' | 'left' | 'right';
  dir?: 'down' | 'up' | 'right';
  /** The least width; the menu is never narrower than its anchor. */
  minWidth?: SpaceLength;
  /** The menu takes its anchor's width and corners exactly, as a picker
   *  that opens beneath its own field does. */
  fit?: boolean;
  keyboard?: boolean;
  /** Caps a menu whose rows carry prose, which would otherwise stretch to
   *  the width of the longest sentence. */
  maxWidth?: SpaceLength;
  /** Caps a long list, which then scrolls, opened on its selected row. */
  maxHeight?: SpaceLength;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const menu = useRef<HTMLDivElement>(null);
  // Taken when the menu opens: the anchor may leave the page while the
  // menu is open.
  const [root] = useState(() => popupRoot(anchor.element));
  const grace = useSafeTriangle(anchor.element, menu, root, onDismiss, !keyboard);
  const parentNest = useContext(PopupNest);
  useEffect(() => parentNest?.(grace.covers), [parentNest, grace.covers]);
  const submenu = useRef<string | null>(null);
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  const focused = useRef(false);
  useLayoutEffect(() => {
    if (!keyboard || focused.current || pos.visibility !== 'visible') return;
    const choices = menu.current?.querySelectorAll<HTMLElement>(
      '[role^="menuitem"]:not([aria-disabled="true"])',
    );
    const selected = menu.current?.querySelector<HTMLElement>(
      '[aria-checked="true"]:not([aria-disabled="true"])',
    );
    (selected ?? choices?.[0])?.focus();
    focused.current = true;
  }, [keyboard, pos.visibility]);
  // A menu that closes while one of its rows, or a row of a flyout drawn
  // from it, holds the focus gives the focus back to its trigger, so a pick
  // leaves the focus where Escape does. React's focus events follow the
  // component tree into a flyout's portal.
  const focusedRow = useRef<EventTarget | null>(null);
  useLayoutEffect(() => {
    const trigger = anchor.element;
    return () => {
      if (focusedRow.current !== null && document.activeElement === focusedRow.current) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [anchor.element]);
  // A press outside closes the menu; so does the focus leaving the
  // document, as a press into an embedded page does. A press inside is
  // one the menu's own element hears, which React carries up from a
  // submenu too, though the submenu draws into the popup root.
  const pressed = useRef<Event | null>(null);
  useEffect(() => {
    if (!keyboard) return;
    const outside = (event: PointerEvent) => {
      if (
        pressed.current !== event &&
        event.target instanceof Node &&
        !anchor.element.contains(event.target)
      )
        onDismiss();
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('blur', onDismiss);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('blur', onDismiss);
    };
  }, [keyboard, anchor.element, onDismiss]);
  // A menu that holds no focus takes Escape before anything under it
  // hears the key, so the key closes the menu and nothing else.
  useEffect(() => {
    if (keyboard) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      event.preventDefault();
      onDismiss();
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [keyboard, onDismiss]);
  // A long list opens on the row that is selected, once the menu has its
  // place and so its height. The list alone scrolls; the page under the
  // menu stays where it is.
  useLayoutEffect(() => {
    if (pos.visibility !== 'visible') return;
    const surface = menu.current?.firstElementChild as HTMLElement | undefined;
    const row = surface?.querySelector<HTMLElement>('[data-sel="true"]');
    if (!surface || !row) return;
    surface.scrollTop = row.offsetTop - (surface.clientHeight - row.offsetHeight) / 2;
  }, [pos.visibility]);
  useLayoutEffect(() => {
    const floating = menu.current!;
    let live = true;
    const update = () => {
      const rect = anchor.element.getBoundingClientRect();
      const edge =
        align === 'auto'
          ? (rect.left + rect.right) / 2 > window.innerWidth / 2
            ? 'right'
            : 'left'
          : align;
      void computePosition(anchor.element, floating, {
        placement:
          dir === 'right'
            ? 'right-start'
            : `${dir === 'down' ? 'bottom' : 'top'}-${edge === 'right' ? 'end' : 'start'}`,
        middleware: [
          offset(6),
          flip({ padding: 8 }),
          shift({ padding: 8 }),
          size({
            padding: 8,
            apply({ availableWidth, availableHeight, elements, rects }) {
              const surface = elements.floating.firstElementChild as HTMLElement;
              const room = `${Math.max(0, availableWidth)}px`;
              const tall = `${Math.max(0, availableHeight)}px`;
              const own = `${rects.reference.width}px`;
              const wanted = fit ? own : `max(${minWidth}, ${own})`;
              const most = fit
                ? wanted
                : maxWidth === undefined
                  ? null
                  : `max(${wanted}, ${maxWidth})`;
              surface.style.minWidth = `min(${wanted}, ${room})`;
              surface.style.maxWidth = most ? `min(${most}, ${room})` : room;
              surface.style.maxHeight =
                maxHeight === undefined ? tall : `min(${maxHeight}, ${tall})`;
              if (fit) surface.style.borderRadius = getComputedStyle(anchor.element).borderRadius;
            },
          }),
        ],
      }).then(({ x, y }) => {
        if (live) setPos({ left: x, top: y, visibility: 'visible' });
      });
    };
    const cleanup = autoUpdate(anchor.element, floating, update);
    return () => {
      live = false;
      cleanup();
    };
  }, [anchor.element, align, dir, minWidth, maxWidth, maxHeight, fit]);
  // A wheel over the menu scrolls the list under the pointer where that list is
  // longer than its box, and nothing otherwise; the page under it never moves.
  useEffect(() => {
    const floating = menu.current!;
    const wheel = (e: WheelEvent) => {
      for (let at = e.target as HTMLElement | null; at; at = at.parentElement) {
        if (at.scrollHeight > at.clientHeight && getComputedStyle(at).overflowY !== 'hidden')
          return;
        if (at === floating) break;
      }
      e.preventDefault();
    };
    floating.addEventListener('wheel', wheel, { passive: false });
    return () => floating.removeEventListener('wheel', wheel);
  }, []);
  return createPortal(
    <div
      ref={menu}
      className="hs-menu-position"
      onPointerDown={(event) => {
        pressed.current = event.nativeEvent;
      }}
      onFocus={(event) => {
        focusedRow.current = event.target;
      }}
      {...(!keyboard && grace.handlers)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(event) => {
        if (!keyboard) return;
        if (event.key === 'Escape' || event.key === 'Tab') {
          if (event.key === 'Escape') {
            event.stopPropagation();
            event.preventDefault();
          }
          anchor.element.focus();
          onDismiss();
          return;
        }
        const choices = [
          ...event.currentTarget.querySelectorAll<HTMLElement>(
            '[role^="menuitem"]:not([aria-disabled="true"])',
          ),
        ];
        const current = choices.indexOf(document.activeElement as HTMLElement);
        const next =
          event.key === 'ArrowDown'
            ? (current + 1) % choices.length
            : event.key === 'ArrowUp'
              ? (current + choices.length - 1) % choices.length
              : event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? choices.length - 1
                  : null;
        if (next !== null) {
          event.stopPropagation();
          event.preventDefault();
          choices[next]?.focus();
        }
      }}
      style={pos}
    >
      <div
        className="hs-menu hs-menu-surface"
        role={keyboard ? 'menu' : undefined}
        style={{
          minWidth: `min(${minWidth}, calc(100vw - var(--space) * 4))`,
          ...(maxWidth !== undefined && { maxWidth }),
        }}
      >
        <PopupNest.Provider value={grace.nest}>
          <OpenSubmenu.Provider value={submenu}>{children}</OpenSubmenu.Provider>
        </PopupNest.Provider>
      </div>
    </div>,
    root,
  );
}

/** The submenu of a menu whose flyout is open, by its row's id: one row's
 *  flyout at a time, so a row the pointer crosses on its way to an open
 *  flyout opens nothing. */
const OpenSubmenu = createContext<{ current: string | null } | null>(null);

/** One row of a shell menu: glyph, label, optional sub/chip/check. @category Overlays */
export function MItem({
  ref,
  icon,
  label,
  sub,
  chip,
  checked,
  selected,
  danger,
  disabled,
  onClick,
  trailing,
}: {
  ref?: Ref<HTMLDivElement>;
  icon?: ReactNode;
  label: string;
  sub?: string;
  chip?: string;
  checked?: boolean;
  selected?: boolean;
  danger?: boolean;
  /** Drawn dimmed and inert: the row stays visible so the reason for it
   *  being unavailable is readable beside it. */
  disabled?: boolean;
  onClick?: () => void;
  /** What sits at the row's end: a switch, a chevron. */
  trailing?: ReactNode;
}) {
  return (
    <div
      ref={ref}
      role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      tabIndex={-1}
      className={`hs-mitem hs-menu-item-row ${
        danger ? 'hs-inkbad hs-hovbox' : disabled ? 'hs-inkdim' : 'hs-inkmut hs-hovbox-ink'
      }`}
      data-sel={selected || checked ? 'true' : 'false'}
      data-disabled={disabled ? 'true' : 'false'}
      onClick={disabled ? undefined : onClick}
      onKeyDown={(event) => {
        if (!disabled && onClick && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onClick();
        }
      }}
    >
      {icon}
      <span className="hs-menu-label">
        <span className="hs-menu-title">{label}</span>
        {sub && <span className="hs-menu-sub">{sub}</span>}
      </span>
      {chip && <span className="hs-menu-chip">{chip}</span>}
      {checked && <CheckGlyph size={13} />}
      {trailing}
    </div>
  );
}

/** A row that opens a flyout on the side with space: while hovered, or
 *  from the keyboard with ArrowRight, Enter or Space, which take the focus
 *  into the flyout, whose rows then take the arrow keys as the menu's do.
 *  ArrowLeft and Escape close a flyout that holds the focus and give it
 *  back to the row. The flyout closes as a menu does, with this row as its
 *  trigger, and a row opens its flyout only while no other row of its menu
 *  holds one.
 *  @category Overlays */
export function MSub({
  icon,
  label,
  minWidth = spaces(55),
  children,
}: {
  icon?: ReactNode;
  label: string;
  /** The flyout's least width. */
  minWidth?: SpaceLength;
  children: ReactNode;
}) {
  const id = useId();
  const open = useContext(OpenSubmenu);
  const row = useRef<HTMLDivElement>(null);
  const [flyout, setFlyout] = useState<{ anchor: MenuAnchor; keyboard: boolean } | null>(null);
  const show = (keyboard: boolean) => {
    if (open) {
      if (open.current !== null && open.current !== id) return;
      open.current = id;
    }
    setFlyout({ anchor: { key: 'submenu', element: row.current! }, keyboard });
  };
  const close = () => {
    if (open?.current === id) open.current = null;
    setFlyout(null);
  };
  return (
    <div
      className="hs-submenu-wrap"
      onPointerMove={() => {
        if (!flyout) show(false);
      }}
      onKeyDown={(event) => {
        const into =
          event.target === row.current &&
          (event.key === 'ArrowRight' || event.key === 'Enter' || event.key === ' ');
        const back = event.key === 'ArrowLeft' && flyout !== null && event.target !== row.current;
        if (!into && !back) return;
        event.preventDefault();
        event.stopPropagation();
        if (into) {
          show(true);
          return;
        }
        row.current?.focus();
        close();
      }}
    >
      <MItem
        ref={row}
        icon={icon}
        label={label}
        selected={flyout !== null}
        trailing={<ChevronRightGlyph size={12} className="hs-submenu-chevron" />}
      />
      {flyout && (
        <MenuSurface
          anchor={flyout.anchor}
          dir="right"
          minWidth={minWidth}
          keyboard={flyout.keyboard}
          onDismiss={close}
        >
          {children}
        </MenuSurface>
      )}
    </div>
  );
}

/** Hairline between menu groups. @category Overlays */
export function MDivider() {
  return <div className="hs-menu-divider" />;
}

/** Mono-caps section label inside a menu. @category Overlays */
export function MSection({ children }: { children: ReactNode }) {
  return <div className="hs-menu-section">{children}</div>;
}

/** The dashboard's pages run no script and place it by CSS. @category Overlays */
export function Tip({
  title,
  sub,
  chip,
}: {
  title: string;
  sub?: string | undefined;
  chip?: string | undefined;
}) {
  return (
    <span className="hs-tip hs-tooltip" data-sub={Boolean(sub)}>
      <span className="hs-tooltip-title">{title}</span>
      {sub && <span className="hs-tooltip-sub">{sub}</span>}
      {chip && <span className="hs-tooltip-chip">{chip}</span>}
    </span>
  );
}

function FloatingTip({
  anchor,
  text,
  more,
  placement = 'bottom-start',
  onPress,
}: {
  anchor: HTMLElement;
  text: string;
  more: TipMore | undefined;
  placement?: TipPlacement;
  /** A press on the mark closes the tip until the pointer leaves the mark
   *  and comes back, so no tip stands beside a menu the press opens. */
  onPress: () => void;
}) {
  const floating = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  useEffect(() => {
    anchor.addEventListener('pointerdown', onPress);
    return () => anchor.removeEventListener('pointerdown', onPress);
  }, [anchor, onPress]);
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
      <Tip title={text} {...more} />
    </div>,
    popupRoot(anchor),
  );
}

/** Where a floating tip sits against its mark. */
type TipPlacement = 'bottom-start' | 'bottom' | 'top' | 'right';

interface TipMore {
  sub?: string | undefined;
  chip?: string | undefined;
}

/** Spread `hover` on the mark and render `tip` inside it. `show` and `hide` open
 *  and close the tip with no pointer move, for words that arrive after a press.
 *  @category Overlays */
export function useFloatingTips(placement?: TipPlacement) {
  const [shown, setShown] = useState<{ key: string; anchor: HTMLElement } | null>(null);
  const [hide] = useState(() => () => setShown(null));
  return (key: string, text: string | undefined, more?: TipMore) => ({
    show: (anchor: HTMLElement) => setShown({ key, anchor }),
    hide,
    hover: {
      onMouseEnter: (e: ReactMouseEvent<HTMLElement>) => setShown({ key, anchor: e.currentTarget }),
      onFocus: (e: FocusEvent<HTMLElement>) => {
        if (e.target.matches(':focus-visible')) setShown({ key, anchor: e.currentTarget });
      },
      onBlur: () => setShown(null),
      onMouseLeave: () => setShown(null),
      onMouseDown: () => setShown(null),
    },
    tip:
      text && shown?.key === key && shown.anchor.isConnected ? (
        <FloatingTip
          anchor={shown.anchor}
          text={text}
          more={more}
          {...(placement && { placement })}
          onPress={hide}
        />
      ) : null,
  });
}
