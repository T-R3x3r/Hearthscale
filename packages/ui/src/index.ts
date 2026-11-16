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
export { OverlayNote } from './OverlayNote.js';

export { Card, type CardProps } from './Card.js';
export { EmptyState, type EmptyStateProps } from './EmptyState.js';

export { Label, Mono, PageTitle, type PageTitleProps } from './Typography.js';
export { EndpointId, shortKey } from './EndpointId.js';

export { TextField, type TextFieldProps } from './TextField.js';
export { FolderPicker } from './FolderPicker.js';
export { CodeInput, type CodeInputProps } from './CodeInput.js';
export { Toggle, type ToggleProps } from './Toggle.js';
export { SegmentedControl, type SegmentedControlProps } from './SegmentedControl.js';

export { Terminal, type TerminalHandle, type TerminalProps } from './Terminal.js';

export { Modal, type ModalProps } from './Modal.js';
export { SelectionDialog } from './SelectionDialog.js';

/* The agent surface: the requests it puts in the person's way. */
export { AskPanel, askTitle, serviceOf, type AskPanelProps } from './AskPanel.js';
export { ownResource, type FormResource, type OwnResources } from './form/fields.js';
export { ThreadMark } from './ThreadMark.js';
export {
  LevelMark,
  PermissionLevelControl,
  type PermissionLevelControlProps,
} from './PermissionLevelControl.js';
export { CodeBlock, type CodeBlockProps } from './CodeBlock.js';
export { parsePatch } from './patch.js';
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
  PlusGlyph,
  PencilGlyph,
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
  ExpandGlyph,
  ExternalGlyph,
  SearchGlyph,
  ThisDeviceGlyph,
  GoGlyph,
  SendGlyph,
  EditGlyph,
  AttachPlusGlyph,
  LockClosedGlyph,
  ShieldGlyph,
  PaletteGlyph,
  KeyboardGlyph,
  PackageGlyph,
  PlugGlyph,
  DeviceGlyph,
  TuneGlyph,
  EyeGlyph,
  TerminalGlyph,
  HammerGlyph,
  BrainGlyph,
  ThinkingGlyph,
  SunGlyph,
  MoonGlyph,
  ChatGlyph,
  CodeGlyph,
  ImageGlyph,
  TableGlyph,
  DiagramGlyph,
  ChartGlyph,
  ForkGlyph,
  CopyGlyph,
  CloseGlyph,
  MenuGlyph,
  GlobeGlyph,
  OfflineGlyph,
  SplitGlyph,
  SwapGlyph,
  MaximizeGlyph,
  RestoreGlyph,
  LevelManualGlyph,
  LevelAutoGlyph,
  LevelSkipGlyph,
  LevelBypassGlyph,
  SkillsGlyph,
  DownloadGlyph,
  HeartGlyph,
  LinkGlyph,
  MailGlyph,
  KeyGlyph,
  SignOutGlyph,
  RestartGlyph,
  progressGlyph,
  ServerGlyph,
  PairedGlyph,
  SensingGlyph,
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
  SettingsCards,
  SettingsHeader,
  SettingsSection,
  HelpTip,
  SettingsSearch,
  SettingsSelect,
  SettingsDocs,
  SettingControls,
  ToggleRow,
  InfoRow,
  LinkRow,
  ListRow,
  ListSettingRow,
  FactRow,
  SettingsButton,
  SettingsNote,
  SettingsActions,
  SettingsTabs,
} from './settings.js';

export {
  Chat,
  type AssetUrl,
  type ChangedFile,
  type ChatContext,
  type SearchPlaces,
  type ChatProps,
  type ChatRecord,
  type ChatRecords,
  type ChatDraft,
  type ChatSource,
  type Dictation,
  type DictationListener,
} from './chat/Chat.js';
export { SuggestionDrawer } from './chat/Dock.js';
export { shelfKey, type AttachedPart, type ShelfItem } from './chat/shelf.js';
export { textDraft } from './chat/editor.js';
export { Kbd } from './Kbd.js';
export { KeyRecorder } from './KeyRecorder.js';
export { percentWords, sizeWords } from './chat/tool-words.js';
export { TextInput, type TextInputProps } from './TextInput.js';
export { Lightbox, type LightboxItem, type LightboxProps } from './Lightbox.js';
export { Meter, type MeterProps } from './Meter.js';
export { Figures, type Figure } from './Figures.js';
export { BarSeries, type BarSeriesProps } from './BarSeries.js';
export { DataTable, type DataTableProps } from './DataTable.js';
export { Bento, BentoTile, type BentoTileProps } from './Bento.js';
export {
  DashboardFrame,
  DashboardNote,
  type DashboardFrameProps,
  type DashboardPage,
  DashboardActions,
  DashboardSaid,
  type DashboardAction,
} from './Dashboard.js';
export { WorldMap, type WorldMapProps } from './WorldMap.js';
export { StatusWord, type StatusTone, type StatusWordProps } from './StatusWord.js';
export { Chip, type ChipProps, type ChipTone } from './Chip.js';
export { AppIcon, type AppIconProps } from './AppIcon.js';
export { MultiSelect, type MultiSelectProps } from './MultiSelect.js';
export { ModelHardwareRows } from './ModelHardwareRows.js';
export {
  ModelPicker,
  type ModelPickerKind,
  type ModelPickerProps,
  type ModelSuggestion,
} from './ModelPicker.js';
export { ThinkingControl, type ThinkingControlProps } from './ThinkingControl.js';
export { ProviderMark } from './ProviderMark.js';
export { Badged } from './Badged.js';
export { SystemIcon, type FileIconSource } from './fileIcons.js';
export {
  ViewFrame,
  WIDGET_STATE_MAX,
  type DisplayHost,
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
  type WindowHost,
} from './view/ViewFrame.js';
export { ViewModal } from './view/ViewModal.js';
export type { SlotHost, TabName } from './chat/slots.js';
export { TabPicture } from './tabs/TabPicture.js';
export { LauncherRow } from './tabs/LauncherRow.js';
export { LiveTerminal, type TerminalSource } from './LiveTerminal.js';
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
export { tokenMs } from './motion/motion.js';
export { useCopy } from './copy.js';
export { CopyButton } from './CopyButton.js';
export { CopyValue } from './CopyValue.js';
export { Markdown } from './chat/markdown.js';
export {
  SettingsBreadcrumbs,
  SettingsFileInput,
  SettingsInput,
  SettingsTextArea,
  ModelLibraryRow,
  ModelMediaOutput,
  ModelRuntimeRow,
} from './ModelSettings.js';
export {
  ModelOffer,
  limitingLicense,
  modelHeld,
  modelOfferRows,
  type ModelOfferRow,
} from './ModelOffer.js';
export { UiIcon, type UiIconName } from './ui-icons.js';
export {
  BrandMark,
  BRAND_NAMES,
  brandOfModel,
  brandOfHost,
  isBrand,
  type Brand,
} from './brand-marks.js';
export { ChatIcon, setChatIconSet } from './chat-icons.js';
/* The roles `ChatIcon` draws, as the contract lists them. */
export { CHAT_ICON_NAMES } from '@hearthscale/contract';
export { ShellConfirm, type ShellConfirmProps } from './ShellConfirm.js';
export { useAsksPerson, usePersonAsked } from './asking.js';
export { ShellWait, type ShellWaitProps } from './ShellWait.js';
export {
  Walkthrough,
  type WalkthroughProps,
  type WalkthroughCard,
  type WalkthroughRow,
} from './Walkthrough.js';
export { Tour, type TourProps, type TourStop } from './Tour.js';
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
  popupRoot,
  spaces,
  type MenuAnchor,
  type SpaceLength,
} from './ShellMenu.js';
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
export { DocsCode } from './docs/DocsCode.js';
export { DocsMarkdown } from './docs/DocsMarkdown.js';
export { DocsPager, DocsUpdated, type DocsNeighbour } from './docs/DocsFoot.js';
export { DocsIcon } from './docs/icons.js';
export {
  MARKET_KINDS,
  MarketBrowse,
  MarketControls,
  type MarketFilters,
} from './market/MarketBrowse.js';
export { MarketDetail, companionsWord } from './market/MarketDetail.js';
export { MarketMark } from './market/MarketMark.js';
export { colourLuminance, luminanceBehind } from './adaptive.js';
export { SchemedImage } from './SchemedImage.js';
export { Carousel } from './Carousel.js';
export { MarketOpenInClient } from './market/MarketOpenInClient.js';
export { MarketRate } from './market/MarketRate.js';
export { KIND_SEGMENTS, browsePath, entryAt, entryHref, filtersAt } from './market/address.js';
export { factLines, hotkeyWords, reviewLines } from './market/facts.js';

export { SignInMethod } from './SignInMethod.js';
export { SidebarAction } from './SidebarAction.js';
export { ModelFit, ModelMemory } from './ModelFit.js';
export { ModelAvatar, PublisherPicturesContext, type PublisherPictures } from './ModelAvatar.js';
export { ServerLog, ModelExecution, type ServerLogEntry } from './ServerDiagnostics.js';
export { UsageData, type UsageSender } from './UsageData.js';
export { useEscape } from './escape.js';
export { useNarrow } from './narrow.js';
export {
  SPOKEN_SECONDS,
  errorGrade,
  languageName,
  orderLanguages,
  ownLanguages,
  speechWords,
} from './SpeechModels.js';
export { usePlaceHistory } from './placeHistory.js';
export { OverlayScroll, type OverlayScrollProps } from './OverlayScroll.js';
export { modelKindWords, whereWords } from './ModelPicker.js';
