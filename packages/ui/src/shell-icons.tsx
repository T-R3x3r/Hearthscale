/**
 * The shell's icon vocabulary. The built-in set is Remix Icon
 * (https://remixicon.com/, Apache-2.0): each glyph names its Remix icon,
 * whose path `remix-paths.ts` holds on the 24-unit viewBox. Fill variants
 * by default; line variants where a lighter mark reads better, and the
 * names below are the record of which. The four sidebar and panel marks
 * are the shell's own rectangles. Every
 * glyph has a role name, and a drop-in set — a folder of monochrome SVGs
 * named by role — replaces the marks it covers through `setIconSet`, each
 * SVG drawn as a mask in the text colour. The transcript's marks are a
 * second vocabulary over the same path table, in `chat-icons.tsx`, with a
 * store and a setter of their own. The window's caption glyphs, the
 * session status mark and the brand are not icons and have no role.
 */
import { useSyncExternalStore, type CSSProperties } from 'react';
import { REMIX } from './remix-paths.js';

export interface GlyphProps {
  size?: number;
  style?: CSSProperties | undefined;
  className?: string | undefined;
}

/** Role → data URL of the SVG a drop-in set draws for it. */
export type IconSvgs = Record<string, string>;

/** The live drop-in set for one vocabulary, with the components that
 *  draw from it subscribed to its changes. */
export function iconStore() {
  let active: IconSvgs | null = null;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  return {
    set(next: IconSvgs | null): void {
      if (next === active) return;
      active = next;
      for (const listener of listeners) listener();
    },
    use(): IconSvgs | null {
      return useSyncExternalStore(
        subscribe,
        () => active,
        () => active,
      );
    },
  };
}

type IconStore = ReturnType<typeof iconStore>;

const shell = iconStore();

/** Puts a drop-in set in front of the built-in marks, in place; null
 *  returns to the built-in set alone. */
export const setIconSet = shell.set;

/**
 * A picture in the text colour: the image is the mask, the ink is
 * currentColor, so any monochrome SVG or PNG fits whatever colour its file
 * carries; drop-in icon sets draw through it. It carries `hs-mask` so the
 * rules that reach a built-in mark's `svg` reach this one too.
 * @category Icons
 */
export function MaskedGlyph({
  svg,
  size,
  style,
  className,
}: {
  /** An SVG or PNG as a URL: a data URL, or one the page may fetch. */
  svg: string;
  size: number;
  style?: CSSProperties | undefined;
  className?: string | undefined;
}) {
  const mask = `url("${svg}") center / contain no-repeat`;
  return (
    <span
      aria-hidden
      className={['hs-mask', className].filter(Boolean).join(' ')}
      style={{
        width: size,
        height: size,
        WebkitMask: mask,
        mask,
        ...style,
      }}
    />
  );
}

/** The store's mark for a role, or null when its set has none. */
function useMasked(
  store: IconStore,
  role: string,
  size: number,
  style: CSSProperties | undefined,
  className: string | undefined,
) {
  const svg = store.use()?.[role];
  return svg ? <MaskedGlyph svg={svg} size={size} style={style} className={className} /> : null;
}

/** A Remix Icon by its remixicon.com name, under a role in one store. */
export function remixGlyph(store: IconStore, role: string, name: string, defaultSize = 16) {
  const d = REMIX[name];
  if (!d) throw new Error(`remix-paths.ts holds no "${name}"`);
  const image = `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${d}"/></svg>`,
  )}`;
  function Glyph({ size = defaultSize, style, className }: GlyphProps) {
    const alt = useMasked(store, role, size, style, className);
    if (alt) return alt;
    return (
      <svg
        className={['hs-glyph', className].filter(Boolean).join(' ')}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        style={style}
      >
        <path d={d} fill="currentColor" />
      </svg>
    );
  }
  /** The picture a mask of the glyph reads: the drop-in set's, else the
   *  Remix path. */
  Glyph.useImage = (): string => store.use()?.[role] ?? image;
  return Glyph;
}

/** A glyph of either vocabulary, as `GoldGlyph` draws it. */
export type RemixGlyph = ReturnType<typeof remixGlyph>;

/** A Remix Icon by its remixicon.com name alone, with no role and so no
 *  drop-in replacement: a mark a documentation page names in its text. */
export function RemixIcon({ name, size = 16 }: { name: string; size?: number }) {
  const d = REMIX[name];
  if (!d) throw new Error(`remix-paths.ts holds no "${name}"`);
  return (
    <svg className="hs-glyph" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} fill="currentColor" />
    </svg>
  );
}

const remix = (role: string, name: string, defaultSize?: number) =>
  remixGlyph(shell, role, name, defaultSize);

/** One of the shell's own marks: a solid evenodd path on the 20-unit viewBox. */
function glyph(role: string, d: string) {
  return function Glyph({ size = 16, style, className }: GlyphProps) {
    const alt = useMasked(shell, role, size, style, className);
    if (alt) return alt;
    return (
      <svg
        className={['hs-glyph', className].filter(Boolean).join(' ')}
        width={size}
        height={size}
        viewBox="0 0 20 20"
        style={style}
      >
        <path d={d} fill="currentColor" fillRule="evenodd" />
      </svg>
    );
  };
}

/** Help. @category Icons */
export const HelpGlyph = remix('help', 'question-fill');
/** Profile. @category Icons */
export const PersonGlyph = remix('person', 'user-3-fill');
/** Settings. @category Icons */
export const GearGlyph = remix('gear', 'settings-fill');
/** Horizontal overflow. @category Icons */
export const DotsGlyph = remix('dots', 'more-fill');
/** Vertical overflow. @category Icons */
export const KebabGlyph = remix('kebab', 'more-2-fill');
/** New session, new tab. @category Icons */
export const PlusGlyph = remix('plus', 'add-fill');
/** Pin. @category Icons */
export const PinGlyph = remix('pin', 'pushpin-2-fill');
/** Rename. @category Icons */
export const PencilGlyph = remix('pencil', 'edit-2-fill');
/** Archive. @category Icons */
export const ArchiveGlyph = remix('archive', 'archive-fill');
/** Delete. @category Icons */
export const TrashGlyph = remix('trash', 'delete-bin-fill');
/** Disclosure, closed. @category Icons */
export const ChevronRightGlyph = remix('chevron-right', 'arrow-right-s-line');
/** Disclosure, open; dropdowns. @category Icons */
export const ChevronDownGlyph = remix('chevron-down', 'arrow-down-s-line');
/** Local device model. @category Icons */
export const LaptopGlyph = remix('laptop', 'cpu-line');
/** A model on another machine the user owns. @category Icons */
export const NetworkGlyph = remix('network', 'server-line');
/** Cloud model. @category Icons */
export const CloudGlyph = remix('cloud', 'cloud-line');
/** Confirmation tick. @category Icons */
export const CheckGlyph = remix('check', 'check-fill');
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
export const MarketGlyph = remix('market', 'apps-fill');
/** Every one of a kind, such as every provider on the model picker's rail. @category Icons */
export const AppsGlyph = remix('apps', 'apps-2-line');
/** File-tree folder. @category Icons */
export const FolderGlyph = remix('folder', 'folder-line');
/** A machine's graphics device. @category Icons */
export const GraphicsGlyph = remix('graphics', 'cpu-line');
/** A machine's memory. @category Icons */
export const MemoryGlyph = remix('memory', 'ram-line');
/** A box that is ticked. @category Icons */
export const CheckedGlyph = remix('checked', 'checkbox-circle-fill');
/** A box that is not ticked. @category Icons */
export const UncheckedGlyph = remix('unchecked', 'checkbox-blank-circle-line');
/** File-tree document. @category Icons */
export const DocGlyph = remix('doc', 'file-fill');
/** A PDF, until its system icon is known. @category Icons */
export const FilePdfGlyph = remix('file-pdf', 'file-pdf-2-fill');
/** A word-processor document, until its system icon is known. @category Icons */
export const FileDocumentGlyph = remix('file-document', 'file-word-fill');
/** A spreadsheet, until its system icon is known. @category Icons */
export const FileSheetGlyph = remix('file-sheet', 'file-excel-fill');
/** A presentation, until its system icon is known. @category Icons */
export const FileSlidesGlyph = remix('file-slides', 'file-ppt-fill');
/** A picture file, until its system icon is known. @category Icons */
export const FilePictureGlyph = remix('file-picture', 'file-image-fill');
/** A sound file, until its system icon is known. @category Icons */
export const FileAudioGlyph = remix('file-audio', 'file-music-fill');
/** A video file, until its system icon is known. @category Icons */
export const FileVideoGlyph = remix('file-video', 'file-video-fill');
/** An archive, until its system icon is known. @category Icons */
export const FileArchiveGlyph = remix('file-archive', 'file-zip-fill');
/** A source or data file, until its system icon is known. @category Icons */
export const FileCodeGlyph = remix('file-code', 'file-code-fill');
/** A Markdown file, until its system icon is known. @category Icons */
export const FileMarkdownGlyph = remix('file-markdown', 'markdown-fill');
/** A plain text file, until its system icon is known. @category Icons */
export const FileTextGlyph = remix('file-text', 'file-text-fill');
/** Browser back. @category Icons */
export const BackGlyph = remix('back', 'arrow-left-line');
/** Browser forward. @category Icons */
export const ForwardGlyph = remix('forward', 'arrow-right-line');
/** Browser reload. @category Icons */
export const ReloadGlyph = remix('reload', 'refresh-line');
/** Panel full-width. @category Icons */
export const ExpandGlyph = remix('expand', 'fullscreen-line');
/** Search. @category Icons */
export const SearchGlyph = remix('search', 'search-line');
/** Go to address. @category Icons */
export const GoGlyph = remix('go', 'arrow-right-up-line');
/** A build GitHub's runner reproduced. @category Icons */
export const VerifiedGlyph = remix('verified', 'verified-badge-fill');
/** A release the registry scanned. @category Icons */
export const ScanGlyph = remix('scan', 'verified-badge-line');
/** Composer send. @category Icons */
export const SendGlyph = remix('send', 'arrow-up-line');
/** Edit a message. @category Icons */
export const EditGlyph = remix('edit', 'edit-fill');
/** Composer attach. @category Icons */
export const AttachPlusGlyph = remix('attach-plus', 'add-fill');
/** Access locked down. @category Icons */
export const LockClosedGlyph = remix('lock-closed', 'lock-fill');
/** Protection — what a permission guards. @category Icons */
export const ShieldGlyph = remix('shield', 'shield-fill');
/** Access opened up. @category Icons */
export const LockOpenGlyph = remix('lock-open', 'lock-unlock-fill');
/** Appearance settings. @category Icons */
export const PaletteGlyph = remix('palette', 'palette-fill');
/** Keybinding settings. @category Icons */
export const KeyboardGlyph = remix('keyboard', 'keyboard-box-fill');
/** Plugin package. @category Icons */
export const PackageGlyph = remix('package', 'box-3-fill');
/** Provider integration. @category Icons */
export const PlugGlyph = remix('plug', 'plug-fill');
/** Schedules. @category Icons */
export const ClockGlyph = remix('clock', 'time-line');
/** A read: an eye. @category Icons */
export const EyeGlyph = remix('eye', 'eye-fill');
/** A shell command. @category Icons */
export const TerminalGlyph = remix('terminal', 'terminal-box-fill');
/** Thinking. @category Icons */
export const BrainGlyph = remix('brain', 'brain-fill');
/** The light scheme. @category Icons */
export const SunGlyph = remix('sun', 'sun-fill');
/** The dark scheme. @category Icons */
export const MoonGlyph = remix('moon', 'moon-fill');
/** A conversation. @category Icons */
export const ChatGlyph = remix('chat', 'chat-3-fill');
/** Generic tool use. @category Icons */
export const HammerGlyph = remix('hammer', 'hammer-fill');
/** Code, or a script run against a page. @category Icons */
export const CodeGlyph = remix('code', 'code-s-slash-fill');
/** An image. @category Icons */
export const ImageGlyph = remix('image', 'image-fill');
/** Rows and columns: a spreadsheet, a CSV. @category Icons */
export const TableGlyph = remix('table', 'table-fill');
/** A diagram: boxes joined by lines. @category Icons */
export const DiagramGlyph = remix('diagram', 'flow-chart');
/** A chart: bars on an axis. @category Icons */
export const ChartGlyph = remix('chart', 'bar-chart-fill');
/** Fork: one line that splits in two. @category Icons */
export const ForkGlyph = remix('fork', 'git-fork-line');
/** A branch of a repository, and the changes read against it. @category Icons */
export const BranchGlyph = remix('branch', 'git-branch-line');
/** File-tree twisty. @category Icons */
export const TreeChevronGlyph = remix('tree-chevron', 'arrow-right-s-line');
/** Site controls: two sliders. @category Icons */
export const TuneGlyph = remix('tune', 'equalizer-fill');
/** Copy a message. @category Icons */
export const CopyGlyph = remix('copy', 'file-copy-line', 13);
/** Done: a copy landed, a step finished. @category Icons */
export const DoneGlyph = remix('done', 'check-line', 13);
/** Step back: the previous picture. @category Icons */
export const ChevronLeftGlyph = remix('chevron-left', 'arrow-left-s-line');
/** Open outside Hearthscale, in the system's own app. @category Icons */
export const ExternalGlyph = remix('external', 'external-link-line');
/** Play a sound, or resume what was paused. @category Icons */
export const PlayGlyph = remix('play', 'play-fill');
/** Pause a sound, or what runs on a timer. @category Icons */
export const PauseGlyph = remix('pause', 'pause-fill');
/** Run a timed task now, outside its time. @category Icons */
export const RunGlyph = remix('run', 'flashlight-fill');
/** The permission level Supervised. @category Icons */
export const LevelManualGlyph = remix('level-manual', 'hand');
/** The permission level Auto. @category Icons */
export const LevelAutoGlyph = remix('level-auto', 'shield-check-fill');
/** The permission level Full access: an open lock. @category Icons */
export const LevelSkipGlyph = remix('level-skip', 'lock-unlock-line');
/** The permission level Bypass all permissions: a warning. @category Icons */
export const LevelBypassGlyph = remix('level-bypass', 'error-warning-fill');
/** Integrations settings. @category Icons */
export const IntegrationsGlyph = remix('integrations', 'puzzle-fill');
/** Skills settings. @category Icons */
export const SkillsGlyph = remix('skills', 'receipt-fill');
/** Take a catalogue entry onto this machine, or an update. @category Icons */
export const DownloadGlyph = remix('download', 'download-2-line');
/** A model's likes on its hub page. @category Icons */
export const HeartGlyph = remix('heart', 'heart-line');
/** A model task that hears or speaks. @category Icons */
export const MicrophoneGlyph = remix('microphone', 'mic-line');
/** A model task on sound. @category Icons */
export const MusicGlyph = remix('music', 'music-2-line');
/** A model task on video. @category Icons */
export const VideoGlyph = remix('video', 'video-line');
/** A helper agent's session, and a model task that learns by reward.
 *  @category Icons */
export const RobotGlyph = remix('robot', 'robot-2-line');
/** A model task on 3D shapes. @category Icons */
export const CubeGlyph = remix('cube', 'box-3-line');
/** A model task that translates. @category Icons */
export const TranslateGlyph = remix('translate', 'translate-2');
/** A link to a place on the page. @category Icons */
export const LinkGlyph = remix('link', 'link');
/** An email address, or a message sent to one. @category Icons */
export const MailGlyph = remix('mail', 'mail-line');
/** A restart: an update installed, a reply regenerated, a step tried
 *  again. @category Icons */
export const RestartGlyph = remix('restart', 'restart-line');
const PROGRESS = [
  remix('progress-1', 'progress-1-fill'),
  remix('progress-2', 'progress-2-fill'),
  remix('progress-3', 'progress-3-fill'),
  remix('progress-4', 'progress-4-fill'),
  remix('progress-5', 'progress-5-fill'),
  remix('progress-6', 'progress-6-fill'),
  remix('progress-7', 'progress-7-fill'),
  remix('progress-8', 'progress-8-fill'),
];
/** A download under way, as a ring filled in eighths: the frame for
 *  `eighth`, 1 to 8. @category Icons */
export function progressGlyph(eighth: number): RemixGlyph {
  return PROGRESS[Math.min(8, Math.max(1, Math.round(eighth))) - 1]!;
}
/** Hearthscale Server's window. @category Icons */
export const ServerGlyph = remix('server', 'cpu-line');
/** Turn an app or the Server on or off. @category Icons */
export const PowerGlyph = remix('power', 'shut-down-line');
/** Close cross, as the tab closers draw it. @category Icons */
export const CloseGlyph = remix('close', 'close-line', 12);
/** Open a narrow page's navigation. @category Icons */
export const MenuGlyph = remix('menu', 'menu-line');
/** Fold a session's history on demand. @category Icons */
export const CompactGlyph = remix('compact', 'collapse-diagonal-line');
/** Browser globe. @category Icons */
export const GlobeGlyph = remix('globe', 'global-line');
/** Split a tile. @category Icons */
export const SplitGlyph = remix('split', 'split-cells-horizontal');
/** Maximize a tile over the workspace. @category Icons */
export const MaximizeGlyph = remix('maximize', 'expand-diagonal-line');
/** Restore a maximized tile. @category Icons */
export const RestoreGlyph = remix('restore', 'collapse-diagonal-line');
/** Unfold the system ladder. @category Icons */
export const LadderOpenGlyph = remix('ladder-open', 'arrow-up-double-line');
/** Fold the system ladder. @category Icons */
export const LadderCloseGlyph = remix('ladder-close', 'arrow-down-double-line');

const PROJECT = {
  open: remix('project-open', 'folder-open-fill'),
  closed: remix('project-closed', 'folder-fill'),
  emptyOpen: remix('project-open-empty', 'folder-open-line'),
  emptyClosed: remix('project-closed-empty', 'folder-line'),
};

/** A project folder, open with its list or closed; one with no sessions
 *  inside is drawn in outline. @category Icons */
export function ProjectGlyph({
  open,
  empty,
  size = 16,
  style,
  className,
}: GlyphProps & { open: boolean; empty: boolean }) {
  const Glyph = empty
    ? open
      ? PROJECT.emptyOpen
      : PROJECT.emptyClosed
    : open
      ? PROJECT.open
      : PROJECT.closed;
  return <Glyph size={size} {...(className && { className })} {...(style && { style })} />;
}

/** The mark in front of a session row: an empty ring at rest, a turning
 *  arc while a turn runs, a filled dot when a turn finished unseen, a
 *  dot in the warning colour while a request waits for the person. The
 *  layers cross-fade, so a state change never pops. @category Icons */
export function SessionStatusGlyph({
  state,
  size = 14,
  style,
  className,
}: GlyphProps & { state: 'rest' | 'working' | 'unread' | 'waiting' }) {
  const fade = (on: boolean) => ({ opacity: on ? 1 : 0, transition: 'opacity var(--dur)' });
  return (
    <svg
      className={['hs-glyph', className].filter(Boolean).join(' ')}
      width={size}
      height={size}
      viewBox="0 0 14 14"
      style={style}
    >
      <circle
        cx={7}
        cy={7}
        r={2.6}
        fill="none"
        stroke="var(--capt)"
        strokeWidth={1.1}
        style={fade(state === 'rest' || state === 'working')}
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
      <circle cx={7} cy={7} r={2.6} fill="var(--warn)" style={fade(state === 'waiting')} />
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
/** Stop the running turn. @category Icons */
export const StopGlyph = remix('stop', 'stop-fill');
/** A request that waits for the person: a checked shield. @category Icons */
export const AskGlyph = remix('ask', 'shield-check-line');
/** Files dropped on the chat. @category Icons */
export const AttachGlyph = remix('attach', 'attachment-2');
/** A skill the agent can use. @category Icons */
export const SkillGlyph = remix('skill', 'sparkling-line');
/** A comment on a changed line. @category Icons */
export const CommentGlyph = remix('comment', 'chat-quote-line');
/** Lines taken from a terminal. @category Icons */
export const TerminalLinesGlyph = remix('terminal-lines', 'terminal-box-line');
/** A command of the composer. @category Icons */
export const CommandGlyph = remix('command', 'slash-commands-2');
/** Attach a file. @category Icons */
export const FileAddGlyph = remix('file-add', 'file-add-line');
/** Attach a folder. @category Icons */
export const FolderAddGlyph = remix('folder-add', 'folder-add-line');
