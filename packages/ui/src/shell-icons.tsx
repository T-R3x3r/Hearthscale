/**
 * The shell's icon vocabulary. The built-in set is the shell's own: solid,
 * stamp-like geometric fills with punched counters, viewBox 20, currentColor,
 * evenodd, paths verbatim from the shell design in `.design-sync/`; its
 * globe is Bootstrap Icons' globe-europe-africa-fill (MIT), scaled 1.25×
 * into the 20-viewBox. Every glyph has a role name, and a drop-in set — a
 * folder of monochrome SVGs named by role — replaces the marks it covers
 * through `setIconSet`, each SVG drawn as a mask in the text colour. The
 * window's caption glyphs, the session status mark and the brand are not
 * icons and have no role.
 */
import { useId, useSyncExternalStore, type CSSProperties } from 'react';

export interface GlyphProps {
  size?: number;
  style?: CSSProperties;
}

/** Role → data URL of the SVG a drop-in set draws for it. */
export type IconSvgs = Record<string, string>;

let active: IconSvgs | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Puts a drop-in set in front of the built-in marks, in place; null
 *  returns to the built-in set alone. */
export function setIconSet(set: IconSvgs | null): void {
  if (set === active) return;
  active = set;
  for (const listener of listeners) listener();
}

function useIconSet(): IconSvgs | null {
  return useSyncExternalStore(subscribe, () => active);
}

/** A drop-in set's SVG in the text colour: the file is the mask, the
 *  ink is currentColor, so any monochrome SVG fits. */
function Masked({
  svg,
  size,
  style,
}: {
  svg: string;
  size: number;
  style: CSSProperties | undefined;
}) {
  const mask = `url("${svg}") center / contain no-repeat`;
  return (
    <span
      aria-hidden
      style={{
        display: 'inline-block',
        width: size,
        height: size,
        flex: 'none',
        background: 'currentColor',
        WebkitMask: mask,
        mask,
        ...style,
      }}
    />
  );
}

/** The active set's mark for a role, or null when it has none. */
function useMasked(role: string, size: number, style: CSSProperties | undefined) {
  const svg = useIconSet()?.[role];
  return svg ? <Masked svg={svg} size={size} style={style} /> : null;
}

function glyph(role: string, d: string) {
  return function Glyph({ size = 16, style }: GlyphProps) {
    const alt = useMasked(role, size, style);
    if (alt) return alt;
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" style={{ flex: 'none', ...style }}>
        <path d={d} fill="currentColor" fillRule="evenodd" />
      </svg>
    );
  };
}

/** Help. @category Icons */
export const HelpGlyph = glyph(
  'help',
  'M10 2.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15ZM7.4 6.2h5.2v3.6h-2.1v1.7H8.4V8.9h2.1v-1H7.4V6.2Zm1 7h2.1v2H8.4v-2Z',
);
/** Profile. @category Icons */
export const PersonGlyph = glyph(
  'person',
  'M10 2.8a3.4 3.4 0 1 1 0 6.8 3.4 3.4 0 0 1 0-6.8ZM3.8 17a6.2 6.2 0 0 1 12.4 0v.5H3.8V17Z',
);
/** Settings. @category Icons */
export const GearGlyph = glyph(
  'gear',
  'M10 2.6l6.4 3.7v7.4L10 17.4l-6.4-3.7V6.3L10 2.6Zm0 4.9a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
);
/** Horizontal overflow. @category Icons */
export const DotsGlyph = glyph(
  'dots',
  'M5 8.6a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Zm5 0a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Zm5 0a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Z',
);
/** Vertical overflow. @category Icons */
export const KebabGlyph = glyph(
  'kebab',
  'M10 3.4a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Zm0 5.2a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Zm0 5.2a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Z',
);
/** New session, new tab. @category Icons */
export const PlusGlyph = glyph(
  'plus',
  'M8.7 3.5h2.6v5.2h5.2v2.6h-5.2v5.2H8.7v-5.2H3.5V8.7h5.2V3.5Z',
);
/** Pin. @category Icons */
export const PinGlyph = glyph('pin', 'M8 3h4v4.8l2.3 2.4v1.8h-3.2V17h-2.2v-5H5.7v-1.8L8 7.8V3Z');
/** Rename. @category Icons */
export const PencilGlyph = glyph('pencil', 'M12.9 3.1l4 4-9.3 9.3H3.6v-4l9.3-9.3Z');
/** Archive. @category Icons */
export const ArchiveGlyph = glyph(
  'archive',
  'M3 4h14v3.4H3V4Zm1 4.4h12V17H4V8.4Zm4 1.6h4v1.7H8V10Z',
);
/** Delete. @category Icons */
export const TrashGlyph = glyph(
  'trash',
  'M8 3h4l.6 1.5H16V6H4V4.5h3.4L8 3ZM5 7.5h10L14.2 17H5.8L5 7.5Z',
);
/** Disclosure, closed. @category Icons */
export const ChevronRightGlyph = glyph(
  'chevron-right',
  'M7.1 3.9 13.2 10l-6.1 6.1-1.6-1.6L10 10 5.5 5.5l1.6-1.6Z',
);
/** Disclosure, open; dropdowns. @category Icons */
export const ChevronDownGlyph = glyph(
  'chevron-down',
  'M10 13.4 4.6 8l1.6-1.6L10 10.2l3.8-3.8L15.4 8 10 13.4Z',
);
/** Local device model. @category Icons */
export const LaptopGlyph = glyph(
  'laptop',
  'M4 4h12v8.2H4V4Zm1.7 1.6v5h8.6v-5H5.7ZM2.5 13.4h15v1.6h-15v-1.6Z',
);
/** Cloud model. @category Icons */
export const CloudGlyph = glyph(
  'cloud',
  'M6.6 15.5a3.6 3.6 0 0 1-.5-7.16 4.7 4.7 0 0 1 9.15.75 3.25 3.25 0 0 1-.75 6.41H6.6Z',
);
/** Confirmation tick. @category Icons */
export const CheckGlyph = glyph(
  'check',
  'M8.2 14.4 4.2 10.4l1.5-1.5 2.5 2.5 6.1-6.1 1.5 1.5-7.6 7.6Z',
);
/** Sidebar expanded. @category Icons */
export const SideWideGlyph = glyph('side-wide', 'M3 3.5h14v13H3v-13Zm5.2 1.7v9.6h7.1V5.2H8.2Z');
/** Sidebar collapsed. @category Icons */
export const SideNarrowGlyph = glyph('side-narrow', 'M3 3.5h14v13H3v-13Zm3.2 1.7v9.6h9.1V5.2H6.2Z');
/** Right panel closed. @category Icons */
export const PanelClosedGlyph = glyph(
  'panel-closed',
  'M3 3.5h14v13H3v-13Zm1.7 1.7v9.6h9.1V5.2H4.7Z',
);
/** Right panel open. @category Icons */
export const PanelOpenGlyph = glyph('panel-open', 'M3 3.5h14v13H3v-13Zm1.7 1.7v9.6h7.1V5.2H4.7Z');
/** Community marketplace. @category Icons */
export const MarketGlyph = glyph(
  'market',
  'M3 3h5.4v5.4H3V3Zm0 8.6h5.4V17H3v-5.4Zm8.6 0H17V17h-5.4v-5.4ZM13.9 1.8l3.2 3.2-3.2 3.2-3.2-3.2 3.2-3.2Z',
);
/** File-tree folder. @category Icons */
export const FolderGlyph = glyph('folder', 'M3 5h5.2l1.5 1.8H17v9.7H3V5Z');
/** File-tree document. @category Icons */
export const DocGlyph = glyph('doc', 'M5 2.5h6.5L15 6v11.5H5v-15Z');
/** Browser back. @category Icons */
export const BackGlyph = glyph(
  'back',
  'M10.8 3.9 4.7 10l6.1 6.1 1.6-1.6-3.4-3.4h7.8v-2.2H9l3.4-3.4-1.6-1.6Z',
);
/** Browser forward. @category Icons */
export const ForwardGlyph = glyph(
  'forward',
  'M9.2 3.9 15.3 10l-6.1 6.1-1.6-1.6 3.4-3.4H3.2v-2.2H11L7.6 5.5l1.6-1.6Z',
);
/** Browser reload. @category Icons */
export const ReloadGlyph = glyph(
  'reload',
  'M10 4.6V1.9l4.2 3.4L10 8.7V6.4a3.8 3.8 0 1 0 3.8 4.1h1.8A5.6 5.6 0 1 1 10 4.6Z',
);
/** Panel full-width. @category Icons */
export const ExpandGlyph = glyph(
  'expand',
  'M11.4 3.3h5.3v5.3l-2-2-2.5 2.5-1.3-1.3 2.5-2.5-2-2ZM8.6 16.7H3.3v-5.3l2 2 2.5-2.5 1.3 1.3-2.5 2.5 2 2Z',
);
/** Search. @category Icons */
export const SearchGlyph = glyph(
  'search',
  'M8.8 3a5.8 5.8 0 0 1 4.6 9.3l3.4 3.4-1.6 1.6-3.4-3.4A5.8 5.8 0 1 1 8.8 3Zm0 2.2a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2Z',
);
/** Go to address. @category Icons */
export const GoGlyph = glyph('go', 'M7 4.8h8.2V13h-2.2V8.6l-6.4 6.4-1.6-1.6 6.4-6.4H7V4.8Z');
/** Composer send. @category Icons */
export const SendGlyph = glyph(
  'send',
  'M10 4.2 15.2 9.4l-1.4 1.4-2.8-2.8v7.8H9V8l-2.8 2.8L4.8 9.4 10 4.2Z',
);
/** Regenerate a turn. @category Icons */
export const RetryGlyph = glyph(
  'retry',
  'M10 4.6V1.9l4.2 3.4L10 8.7V6.4a3.8 3.8 0 1 0 3.8 4.1h1.8A5.6 5.6 0 1 1 10 4.6Z',
);
/** Edit a message. @category Icons */
export const EditGlyph = glyph(
  'edit',
  'M4 13.2 12.6 4.6l2.8 2.8L6.8 16H4v-2.8Zm10.2-10.2 1.4-1.4 2.8 2.8-1.4 1.4-2.8-2.8Z',
);
/** Composer attach. @category Icons */
export const AttachPlusGlyph = glyph('attach-plus', 'M9 4h2v5h5v2h-5v5H9v-5H4V9h5V4Z');
/** Access locked down. @category Icons */
export const LockClosedGlyph = glyph(
  'lock-closed',
  'M10 2.8a3.6 3.6 0 0 1 3.6 3.6V8H15v8.5H5V8h1.4V6.4A3.6 3.6 0 0 1 10 2.8Zm0 1.7A1.9 1.9 0 0 0 8.1 6.4V8h3.8V6.4A1.9 1.9 0 0 0 10 4.5Z',
);
/** Access opened up. @category Icons */
export const LockOpenGlyph = glyph(
  'lock-open',
  'M10 2.8a3.6 3.6 0 0 1 3.55 3l-1.7.35A1.9 1.9 0 0 0 8.1 6.4V8H15v8.5H5V8h1.4V6.4A3.6 3.6 0 0 1 10 2.8Z',
);
/** Appearance settings. @category Icons */
export const PaletteGlyph = glyph(
  'palette',
  'M10 2.8c4.1 0 7.4 2.9 7.4 6.5 0 2.3-1.9 3.5-3.6 3.5h-1.6c-.9 0-1.4.6-1.4 1.3 0 .5.2.8.5 1.2.3.4.5.8.5 1.3 0 .9-.8 1.6-1.8 1.6-4.1 0-7.4-3.3-7.4-7.7S5.9 2.8 10 2.8ZM6.1 7.3a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Zm3.9-2.6a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Zm3.9 2.6a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Z',
);
/** Keybinding settings. @category Icons */
export const KeyboardGlyph = glyph(
  'keyboard',
  'M2.5 5.5h15v9h-15v-9Zm2 2v1.5h1.5V7.5H4.5Zm3 0v1.5H9V7.5H7.5Zm3 0v1.5h1.5V7.5h-1.5Zm3 0v1.5H15V7.5h-1.5Zm-9 3.5v1.5h1.5V11H4.5Zm3 0v1.5h6V11h-6Zm7.5 0v1.5H15V11h-1.5Z',
);
/** Plugin package. @category Icons */
export const PackageGlyph = glyph(
  'package',
  'M3.2 6 10 2.6 16.8 6v8L10 17.4 3.2 14V6Zm6.8-1.5L6 6.6l4 2 4-2-4-2.1ZM4.9 8v5l4.2 2.1v-5L4.9 8Zm10.2 0-4.2 2.1v5l4.2-2.1V8Z',
);
/** Provider integration. @category Icons */
export const PlugGlyph = glyph(
  'plug',
  'M7 2.5h1.8V6h2.4V2.5H13V6h1.5v3.2a4.5 4.5 0 0 1-3.6 4.4v3.9H9.1v-3.9A4.5 4.5 0 0 1 5.5 9.2V6H7V2.5Z',
);
/** Schedules. @category Icons */
export const ClockGlyph = glyph(
  'clock',
  'M10 2.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15Zm-.8 3v4.9l3.7 2.2.8-1.4-2.9-1.7V5.5H9.2Z',
);
/** A read: an eye. @category Icons */
export const EyeGlyph = glyph(
  'eye',
  'M10 5c3.9 0 7 2.4 8.4 5-1.4 2.6-4.5 5-8.4 5s-7-2.4-8.4-5C3 7.4 6.1 5 10 5Zm0 2.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6Zm0 1.5a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Z',
);
/** A shell command: a prompt in a plate. @category Icons */
export const TerminalGlyph = glyph(
  'terminal',
  'M3 4h14v12H3V4Zm2.6 2.6L5 7.8l2.2 2.2L5 12.2l1.6 1.2 3.2-3.4-3.2-3.4Zm4.4 6.2h5v1.6h-5v-1.6Z',
);
/** Thinking: two lobes. @category Icons */
export const BrainGlyph = glyph(
  'brain',
  'M9.2 3.4a3 3 0 0 0-3 2.4 3 3 0 0 0-2.1 3.9 3 3 0 0 0 .6 5 3 3 0 0 0 4.5 1.4V3.4ZM10.8 3.4v12.7a3 3 0 0 0 4.5-1.4 3 3 0 0 0 .6-5 3 3 0 0 0-2.1-3.9 3 3 0 0 0-3-2.4Z',
);
/** The light scheme. @category Icons */
export const SunGlyph = glyph(
  'sun',
  'M10 6.2a3.8 3.8 0 1 1 0 7.6 3.8 3.8 0 0 1 0-7.6ZM9.2 2h1.6v2.6H9.2V2Zm0 13.4h1.6V18H9.2v-2.6ZM2 9.2h2.6v1.6H2V9.2Zm13.4 0H18v1.6h-2.6V9.2ZM4.3 5.4l1.1-1.1 1.9 1.9-1.1 1.1-1.9-1.9Zm8.4 8.4 1.1-1.1 1.9 1.9-1.1 1.1-1.9-1.9Zm1.9-9.5 1.1 1.1-1.9 1.9-1.1-1.1 1.9-1.9ZM5.4 15.7l-1.1-1.1 1.9-1.9 1.1 1.1-1.9 1.9Z',
);
/** The dark scheme. @category Icons */
export const MoonGlyph = glyph('moon', 'M12 2.5A7.5 7.5 0 1 0 17.5 12 5.8 5.8 0 0 1 12 2.5Z');
/** A conversation. @category Icons */
export const ChatGlyph = glyph('chat', 'M3 4.5h14v9H10.6L7 16.6v-3.1H3v-9Z');
/** Generic tool use. @category Icons */
export const HammerGlyph = glyph(
  'hammer',
  'M3.5 6.2 9.5 2.8 11.6 6.4 5.6 9.8ZM7.6 8.3 9.4 7.3 14.8 16.5 13 17.5Z',
);
/** Code, or a script run against a page. @category Icons */
export const CodeGlyph = glyph(
  'code',
  'M12.4 4.4 18 10l-5.6 5.6-1.7-1.7L14.6 10l-3.9-3.9 1.7-1.7ZM7.6 4.4 2 10l5.6 5.6 1.7-1.7L5.4 10l3.9-3.9-1.7-1.7Z',
);
/** A pointer: clicking something on a page. @category Icons */
export const CursorGlyph = glyph(
  'cursor',
  'M5.4 2.6 14.2 11.4H9.6l2.3 4.8-2 .9-2.3-4.8-2.2 2.3V2.6Z',
);
/** Scrolling a page. @category Icons */
export const ScrollGlyph = glyph(
  'scroll',
  'M10 2.8 14 6.8H6l4-4ZM5.6 9.2h8.8v1.6H5.6V9.2ZM10 17.2 6 13.2h8l-4 4Z',
);
/** An image: a frame with a punched horizon and sun. @category Icons */
export const ImageGlyph = glyph(
  'image',
  'M3 4h14v12H3V4Zm1.6 1.6v7.2l3.2-3.4 2.4 2.6 2-1.8 3.2 3.2V5.6H4.6Zm8.2 1.2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Z',
);
/** Fork: one line that splits in two. @category Icons */
export const ForkGlyph = glyph(
  'fork',
  'M5.5 2.5a2.2 2.2 0 0 1 .8 4.25v2.1c0 .6.5 1.1 1.1 1.1h5.2c.6 0 1.1-.5 1.1-1.1v-2.1a2.2 2.2 0 1 1 1.6 0v2.1a2.7 2.7 0 0 1-2.7 2.7H7.4a2.7 2.7 0 0 1-2.7-2.7v-2.1a2.2 2.2 0 0 1 .8-4.25Zm4.5 8.6a2.2 2.2 0 0 1 .8 4.25V17.5H9.2v-2.15a2.2 2.2 0 0 1 .8-4.25Z',
);
/** The mark in front of a session row: an empty ring at rest, a turning
 *  arc while a turn runs, a filled dot when a turn finished unseen. The
 *  three layers cross-fade, so a state change never pops. @category Icons */
export function SessionStatusGlyph({
  state,
  size = 14,
  style,
}: GlyphProps & { state: 'rest' | 'working' | 'unread' }) {
  const fade = (on: boolean) => ({ opacity: on ? 1 : 0, transition: 'opacity 0.14s' });
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" style={{ flex: 'none', ...style }}>
      <circle
        cx={7}
        cy={7}
        r={2.6}
        fill="none"
        stroke="var(--capt)"
        strokeWidth={1.1}
        style={fade(state !== 'unread')}
      />
      <circle
        className="hs-spin"
        cx={7}
        cy={7}
        r={2.6}
        fill="none"
        stroke="var(--mut)"
        strokeWidth={1.1}
        strokeDasharray="3.7 12.6"
        strokeLinecap="round"
        style={fade(state === 'working')}
      />
      <circle cx={7} cy={7} r={2.6} fill="var(--text)" style={fade(state === 'unread')} />
    </svg>
  );
}
/** A project: an angled folder whose tab hinges open with its list. The
 *  root carries `data-open`; the tab's motion is the `hs-flap` rule.
 *  @category Icons */
export function ProjectGlyph({ open, size = 16, style }: GlyphProps & { open: boolean }) {
  const alt = useMasked(open ? 'project-open' : 'project-closed', size, style);
  if (alt) return alt;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      data-open={open ? 'true' : 'false'}
      style={{ flex: 'none', ...style }}
    >
      <path d="M2.6 6.9h14.8l-1.4 9.5H4L2.6 6.9Z" fill="currentColor" />
      <path className="hs-flap" d="M2.6 4.2h6.4l1.7 3.2H2.6V4.2Z" fill="currentColor" />
    </svg>
  );
}
/** File-tree twisty. @category Icons */
export const TreeChevronGlyph = glyph(
  'tree-chevron',
  'M7.1 4.6 12.5 10l-5.4 5.4-1.5-1.5L9.5 10 5.6 6.1l1.5-1.5Z',
);

/** Site controls, as every browser marks them: two sliders with their
 *  knobs. Drawn as separate shapes rather than one evenodd path, so a knob
 *  sits on its bar instead of punching a hole in it. @category Icons */
export function TuneGlyph({ size = 16, style }: GlyphProps) {
  const alt = useMasked('tune', size, style);
  if (alt) return alt;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" style={{ flex: 'none', ...style }}>
      <path d="M2.4 6.3h15.2v1.6H2.4zM2.4 12.1h15.2v1.6H2.4z" fill="currentColor" />
      <circle cx={13.3} cy={7.1} r={2.9} fill="currentColor" />
      <circle cx={6.7} cy={12.9} r={2.9} fill="currentColor" />
    </svg>
  );
}

/** The user-message copy glyph — two solid sheets, no evenodd punch. @category Icons */
export function CopyGlyph({ size = 13, style }: GlyphProps) {
  const alt = useMasked('copy', size, style);
  if (alt) return alt;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" style={{ flex: 'none', ...style }}>
      <path d="M7 3h9v11h-2.2V5.2H7V3Z" fill="currentColor" />
      <path d="M4 6h9v11H4V6Z" fill="currentColor" />
    </svg>
  );
}

/** Close cross on the 10-viewBox, as the window and tab closers draw it. @category Icons */
export function CloseGlyph({ size = 9, style }: GlyphProps) {
  const alt = useMasked('close', size + 3, style);
  if (alt) return alt;
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" style={{ flex: 'none', ...style }}>
      <path
        d="M2 0.9 5 3.9 8 0.9 9.1 2 6.1 5l3 3L8 9.1 5 6.1l-3 3L0.9 8l3-3-3-3L2 0.9Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** Browser globe. @category Icons */
export function GlobeGlyph({ size = 16, style }: GlyphProps) {
  const alt = useMasked('globe', size, style);
  if (alt) return alt;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" style={{ flex: 'none', ...style }}>
      <g transform="scale(1.25)">
        <path
          d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0m0 1a6.97 6.97 0 0 0-4.335 1.505l-.285.641a.847.847 0 0 0 1.48.816l.244-.368a.81.81 0 0 1 1.035-.275.81.81 0 0 0 .722 0l.262-.13a1 1 0 0 1 .775-.05l.984.34q.118.04.243.054c.784.093.855.377.694.801a.84.84 0 0 1-1.035.487l-.01-.003C8.273 4.663 7.747 4.5 6 4.5 4.8 4.5 3.5 5.62 3.5 7c0 3 1.935 1.89 3 3 1.146 1.194-1 4 2 4 1.75 0 3-3.5 3-4.5 0-.704 1.5-1 1-2.5-.097-.291-.396-.568-.642-.756-.173-.133-.206-.396-.051-.55a.334.334 0 0 1 .42-.043l1.085.724a.276.276 0 0 0 .348-.035c.15-.15.414-.083.488.117.16.428.445 1.046.847 1.354A7 7 0 0 0 8 1"
          fill="currentColor"
          fillRule="evenodd"
        />
      </g>
    </svg>
  );
}

/** The width the system strokes its caption symbols with: one whole
 *  device pixel. The close cross asks for a tenth more and is drawn
 *  unsmoothed, which lays down about a third more ink than it asks for;
 *  matching that mass is what keeps the mark from thickening when the
 *  system paints its own cross over the hovered button. */
function captionStroke(halo = 1): number {
  const ratio = window.devicePixelRatio;
  return (Math.round(ratio) * halo) / ratio;
}

/** Window minimize caption glyph (10-viewBox stroke, as Windows draws it). @category Icons */
export function WinMinGlyph() {
  return (
    <svg width={10} height={10} viewBox="0 0 10 10">
      <path d="M0 5h10" stroke="currentColor" strokeWidth={captionStroke()} fill="none" />
    </svg>
  );
}
/** Window maximize caption glyph. @category Icons */
export function WinMaxGlyph() {
  return (
    <svg width={10} height={10} viewBox="0 0 10 10">
      <rect
        x={0.8}
        y={0.8}
        width={8.4}
        height={8.4}
        fill="none"
        stroke="currentColor"
        strokeWidth={captionStroke()}
      />
    </svg>
  );
}
/** Window restore caption glyph, for a maximized window. @category Icons */
export function WinRestoreGlyph() {
  return (
    <svg width={10} height={10} viewBox="0 0 10 10">
      <g fill="none" stroke="currentColor" strokeWidth={captionStroke()}>
        <rect x={0.8} y={2.8} width={6.4} height={6.4} />
        <path d="M2.9 2.6V0.8h6.3v6.3H7.4" />
      </g>
    </svg>
  );
}
/** Window close caption glyph. The system paints this same mark over the
 *  hovered button, so this one copies it: corner to corner of the box and
 *  clipped there, at the weight the system's own rasterizer lands on.
 *  Anything else and the mark changes under the pointer. @category Icons */
export function WinCloseGlyph() {
  return (
    <svg width={10} height={10} viewBox="0 0 10 10">
      <path
        d="M0 0l10 10M10 0 0 10"
        stroke="currentColor"
        strokeWidth={captionStroke(1.3)}
        fill="none"
      />
    </svg>
  );
}

/** The small gradient Mark that closes an assistant turn: the five bars
 *  as gradient-filled rounded rects. Fills, not strokes — a gradient
 *  stroke does not paint reliably in Chromium — and per-instance defs,
 *  since useId's colons are invalid inside url(#…).
 *  @category Brand */
export function TurnMark() {
  const id = `hsmg-${useId().replace(/:/g, '')}`;
  return (
    <svg width={19} height={15} viewBox="9 14 46 36">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd77e" />
          <stop offset="1" stopColor="#ef8409" />
        </linearGradient>
      </defs>
      <g fill={`url(#${id})`}>
        <rect x={11} y={27} width={6} height={20} rx={3} />
        <rect x={20} y={19} width={6} height={28} rx={3} />
        <rect x={29} y={14} width={6} height={33} rx={3} />
        <rect x={38} y={19} width={6} height={28} rx={3} />
        <rect x={47} y={27} width={6} height={20} rx={3} />
      </g>
    </svg>
  );
}
