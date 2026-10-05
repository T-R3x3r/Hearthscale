/**
 * @hearthscale/ui — the design system every Hearthscale surface is built from.
 *
 * Everything must render inside a single `<ThemeRoot>`; see README.
 */

export { ThemeRoot, useScheme, type ThemePreference, type ThemeRootProps } from './ThemeRoot.js';

export { Mark, Lockup, type MarkProps, type LockupProps } from './Logo.js';

export {
  Button,
  IconButton,
  type ButtonProps,
  type ButtonSize,
  type ButtonVariant,
  type IconButtonProps,
  type IconButtonSize,
} from './Button.js';

export { Notice } from './Notice.js';

export { Card, type CardProps } from './Card.js';

export { Label, Mono, PageTitle, type PageTitleProps } from './Typography.js';

export { TextField, type TextFieldProps } from './TextField.js';
export { CodeInput, type CodeInputProps } from './CodeInput.js';
export { Toggle, type ToggleProps } from './Toggle.js';
export { SegmentedControl, type SegmentedControlProps } from './SegmentedControl.js';

export { Terminal, type TerminalHandle, type TerminalProps } from './Terminal.js';

export { Modal, type ModalProps } from './Modal.js';
export { SelectionDialog } from './SelectionDialog.js';

/* The agent surface: the requests it puts in the person's way. */
export { AskPanel, askTitle, serviceOf, type AskPanelProps } from './AskPanel.js';
export { ThreadMark } from './ThreadMark.js';
export {
  LevelMark,
  LevelMenu,
  PermissionLevelControl,
  type PermissionLevelControlProps,
} from './PermissionLevelControl.js';
export { CodeBlock, type CodeBlockProps } from './CodeBlock.js';
export {
  DiffView,
  parsePatch,
  type DiffLine,
  type DiffSelection,
  type DiffViewProps,
  type Hunk,
  type ParsedPatch,
  type PatchFile,
} from './Diff.js';
export { Diagram, type DiagramProps } from './Diagram.js';
export { Chart, type ChartProps } from './Chart.js';
export { HearthPulse, type HearthPulseProps, type PulseVariant } from './HearthPulse.js';
/* The shell surface: the desktop client's glass shell primitives. The
   Remix Icon glyphs (https://remixicon.com/) are its icon vocabulary; the
   popup primitives carry the two frost recipes. All of it renders inside
   `.hs-shell`. */
export {
  HelpGlyph,
  PersonGlyph,
  GearGlyph,
  DotsGlyph,
  KebabGlyph,
  PlusGlyph,
  PinGlyph,
  PencilGlyph,
  ArchiveGlyph,
  TrashGlyph,
  ChevronRightGlyph,
  ChevronDownGlyph,
  LaptopGlyph,
  NetworkGlyph,
  ClockGlyph,
  PlayGlyph,
  PauseGlyph,
  RunGlyph,
  CloudGlyph,
  CheckGlyph,
  SideWideGlyph,
  SideNarrowGlyph,
  MarketGlyph,
  AppsGlyph,
  FolderGlyph,
  GraphicsGlyph,
  MemoryGlyph,
  CheckedGlyph,
  UncheckedGlyph,
  DocGlyph,
  BackGlyph,
  ForwardGlyph,
  ReloadGlyph,
  ExpandGlyph,
  SearchGlyph,
  GoGlyph,
  SendGlyph,
  EditGlyph,
  AttachPlusGlyph,
  LockClosedGlyph,
  ShieldGlyph,
  LockOpenGlyph,
  PaletteGlyph,
  KeyboardGlyph,
  PackageGlyph,
  PlugGlyph,
  TreeChevronGlyph,
  TuneGlyph,
  EyeGlyph,
  TerminalGlyph,
  HammerGlyph,
  BrainGlyph,
  SunGlyph,
  MoonGlyph,
  ChatGlyph,
  CodeGlyph,
  ImageGlyph,
  TableGlyph,
  DiagramGlyph,
  ChartGlyph,
  ForkGlyph,
  BranchGlyph,
  SessionStatusGlyph,
  ProjectGlyph,
  CopyGlyph,
  CloseGlyph,
  MenuGlyph,
  CompactGlyph,
  GlobeGlyph,
  SplitGlyph,
  SwapGlyph,
  MaximizeGlyph,
  RestoreGlyph,
  LevelManualGlyph,
  LevelAutoGlyph,
  LevelSkipGlyph,
  LevelBypassGlyph,
  IntegrationsGlyph,
  SkillsGlyph,
  DownloadGlyph,
  HeartGlyph,
  MicrophoneGlyph,
  MusicGlyph,
  VideoGlyph,
  RobotGlyph,
  CubeGlyph,
  TranslateGlyph,
  LinkGlyph,
  MailGlyph,
  RestartGlyph,
  progressGlyph,
  ServerGlyph,
  PowerGlyph,
  WinMinGlyph,
  WinMaxGlyph,
  WinRestoreGlyph,
  WinCloseGlyph,
  MaskedGlyph,
  type GlyphProps,
  type RemixGlyph,
  setIconSet,
  type IconSvgs,
} from './shell-icons.js';

export {
  NavHeader,
  NavRow,
  NavRailItem,
  SettingsTitle,
  SettingsCard,
  SettingsHeader,
  SettingsSection,
  HelpTip,
  SettingsSearch,
  SettingsSelect,
  SettingsDocs,
  ToggleRow,
  InfoRow,
  LinkRow,
  ListRow,
  FactRow,
  SettingsButton,
  SettingsNote,
  SettingsActions,
} from './settings.js';

export {
  Chat,
  type AssetUrl,
  type ChatContext,
  type ChatProps,
  type ChatRecord,
  type ChatRecords,
  type ChatDraft,
  type ChatSource,
  type ViewHost,
} from './chat/Chat.js';
export { SuggestionDrawer } from './chat/Dock.js';
export { shelfKey, type AttachedPart, type ShelfItem } from './chat/shelf.js';
export { survives, type ReviewComment } from './panel/review.js';
export { textDraft } from './chat/editor.js';
export { Kbd } from './Kbd.js';
export { percentWords, sizeWords } from './chat/tool-words.js';
export { TextInput, type TextInputProps } from './TextInput.js';
export { Lightbox, type LightboxItem, type LightboxProps } from './Lightbox.js';
export { Meter, type MeterProps } from './Meter.js';
export { StatusWord, type StatusTone, type StatusWordProps } from './StatusWord.js';
export { Chip, type ChipProps, type ChipTone } from './Chip.js';
export { AppIcon, type AppIconProps } from './AppIcon.js';
export { ModelPicker, type ModelPickerKind, type ModelPickerProps } from './ModelPicker.js';
export { ProviderMark } from './ProviderMark.js';
export { SystemIcon, type FileIconSource } from './panel/fileIcons.js';
export {
  ViewFrame,
  type DisplayHost,
  type DisplayPlace,
  type ExtensionView,
  type ModalHost,
  type SampledMessage,
  type SampleRequest,
  type TabViewTarget,
  type ViewDownload,
  type ViewExtensions,
  type ViewInstance,
  type ViewMessage,
  type ViewResult,
  type ViewSource,
  type ViewTarget,
  type WidgetStateHost,
} from './view/ViewFrame.js';
export { ViewModal } from './view/ViewModal.js';
export type { ViewPlacement } from './view/ViewSlot.js';
export type { SlotHost, TabName } from './chat/slots.js';
export { PanelTabBody, PanelTabMark, TabPicture, type PanelTabBodyProps } from './panel/TabBody.js';
export type { PanelHistory } from './panel/history.js';
export { BrowserPages, createPageHost } from './panel/BrowserPages.js';
export { addressOf } from './panel/BrowserTab.js';
export { LauncherRow } from './panel/LauncherRow.js';
export { TerminalTab } from './panel/TerminalTab.js';
export {
  instanceTab,
  newTabId,
  type AppPanel,
  type BrowserPage,
  type CorePanel,
  type DiffSource,
  type PageHost,
  type PanelKind,
  type PanelRefusal,
  type PanelSource,
  type PanelTab,
} from './panel/types.js';
/* The frame: the rail, and the workspace of tiles over one stable layer of
   surfaces. */
export { Workspace } from './workspace/Workspace.js';
export { Rail } from './rail/Rail.js';
export type {
  Direction,
  LaneControl,
  LayoutNode,
  Rect,
  SplitNode,
  SurfaceDescriptor,
  TabDescriptor,
  TabDrop,
  TileNode,
  WorkspaceLayout,
  WorkspaceProps,
} from './workspace/types.js';
export type { RailApp, RailProps, RailRung } from './rail/types.js';
export { Markdown } from './chat/markdown.js';
export {
  SettingsTabs,
  SettingsBreadcrumbs,
  SettingsFileInput,
  SettingsInput,
  SettingsTextArea,
  ModelLibraryRow,
  ModelMediaOutput,
  ModelRuntimeRow,
} from './ModelSettings.js';
export { UiIcon, type UiIconName } from './ui-icons.js';
export {
  BrandMark,
  BRAND_NAMES,
  brandOfModel,
  brandOfPublisher,
  brandOfHost,
  brandOfService,
  type Brand,
} from './brand-marks.js';
export { ChatIcon, setChatIconSet } from './chat-icons.js';
/* The roles `ChatIcon` draws, as the contract lists them. */
export { CHAT_ICON_NAMES } from '@hearthscale/contract';
export { ShellConfirm, type ShellConfirmProps } from './ShellConfirm.js';
export { ShellWait, type ShellWaitProps } from './ShellWait.js';
export {
  Walkthrough,
  type WalkthroughProps,
  type WalkthroughCard,
  type WalkthroughRow,
} from './Walkthrough.js';
export { ShellTextSheet, type ShellTextSheetProps } from './ShellTextSheet.js';
export {
  MenuSurface,
  MItem,
  MSub,
  MDivider,
  MSection,
  Tip,
  useFloatingTips,
  anchorFrom,
  type MenuAnchor,
} from './ShellMenu.js';
export { SidebarRowMetrics, type SidebarRowHeights } from './SidebarRowMetrics.js';
export * from './UnknownPart.js';

export {
  ModelBrowser,
  ModelCapabilities,
  ModelBrowserRow,
  ModelHeader,
  ModelTile,
  ModelStat,
  ModelDetails,
} from './ModelBrowser.js';
export { DocsCode, DocsMarkdown } from './docs/DocsMarkdown.js';
export { DocsPager, DocsUpdated, type DocsNeighbour } from './docs/DocsFoot.js';
export { DocsIcon } from './docs/icons.js';
export {
  MARKET_KINDS,
  MarketBrowse,
  MarketControls,
  type MarketFilters,
} from './market/MarketBrowse.js';
export { MarketDetail } from './market/MarketDetail.js';
export { MarketMark } from './market/MarketMark.js';
export { useAdaptiveGlass } from './adaptive.js';
export { SchemedImage } from './SchemedImage.js';
export { MarketOpenInClient } from './market/MarketOpenInClient.js';
export { KIND_SEGMENTS, browsePath, entryAt, entryHref, filtersAt } from './market/address.js';
export { factLines } from './market/facts.js';

export { SignInMethod } from './SignInMethod.js';
export { SidebarAction } from './SidebarAction.js';
export { ModelFit } from './ModelFit.js';
export { ModelAvatar } from './ModelAvatar.js';
export { ServerLog, ModelExecution, type ServerLogEntry } from './ServerDiagnostics.js';
export { PerformanceReports } from './PerformanceReports.js';
export { useEscape } from './escape.js';
export { useNarrow } from './narrow.js';
export { MODEL_KIND_WORDS, whereWords } from './ModelPicker.js';
