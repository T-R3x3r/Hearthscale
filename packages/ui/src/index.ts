/**
 * @hearthscale/ui — the design system every Hearthscale surface is built from.
 *
 * Everything must render inside a single `<ThemeRoot>`; see README.
 */

export { ThemeRoot, type ThemePreference, type ThemeRootProps } from './ThemeRoot.js';

export {
  Mark,
  Lockup,
  StackedLockup,
  type MarkProps,
  type LockupProps,
  type StackedLockupProps,
} from './Logo.js';

export {
  Button,
  IconButton,
  type ButtonProps,
  type ButtonSize,
  type ButtonVariant,
  type IconButtonProps,
  type IconButtonSize,
} from './Button.js';
export { DownloadButton, type DownloadButtonProps } from './DownloadButton.js';

export { Notice, GoldLink, GoldActionButton } from './Notice.js';

export { Card, ListRow, type CardProps, type ListRowProps } from './Card.js';

export {
  MonoLabel,
  SectionLabel,
  PageTitle,
  Avatar,
  type MonoLabelProps,
  type PageTitleProps,
  type AvatarProps,
} from './Typography.js';

export { TextField, type TextFieldProps } from './TextField.js';
export {
  SegmentedControl,
  type SegmentedControlProps,
  type SegmentedOption,
} from './SegmentedControl.js';
export { Toggle, type ToggleProps } from './Toggle.js';
export { SettingRow, type SettingRowProps } from './SettingRow.js';

export { Terminal, type TerminalHandle, type TerminalProps } from './Terminal.js';

export { Modal, type ModalProps } from './Modal.js';
export { SelectionDialog } from './SelectionDialog.js';
export { Sheet, type SheetProps } from './Sheet.js';
export { Menu, MenuItem, MenuSeparator, type MenuProps, type MenuItemProps } from './Menu.js';

export {
  PageHeader,
  RelayIndicator,
  type PageHeaderProps,
  type RelayStatus,
} from './PageHeader.js';
export { SidebarItem, type SidebarItemProps } from './SidebarItem.js';
export { ConversationRow, type ConversationRowProps } from './ConversationRow.js';

export { Composer, type ComposerProps } from './Composer.js';

/* The agent surface: the timeline of what the agent did, the cards it puts in
   the user's way, and the task panel's rows. */
export {
  TimelineEntry,
  TimelineStub,
  TimelineCollapse,
  TimelineCollapseStrip,
  type TimelineEntryProps,
  type TimelineTone,
} from './Timeline.js';
export { ToolChip, type ToolChipProps } from './ToolChip.js';
export { PermissionCard, type PermissionCardProps } from './PermissionCard.js';
export { ThreadMark } from './ThreadMark.js';
export {
  PermissionLevelControl,
  PERMISSION_LEVEL_LABELS,
  type PermissionLevel,
  type PermissionLevelControlProps,
} from './PermissionLevelControl.js';
export { DecisionsCard, type Decision } from './DecisionsCard.js';
export {
  AgentErrorCard,
  type AgentErrorCardProps,
  type AgentErrorAction,
} from './AgentErrorCard.js';
export { QuestionCard, OptionNumber, type QuestionCardProps } from './QuestionCard.js';
export { PlanRow, type PlanRowProps, type PlanStepState } from './PlanRow.js';
export { WorkingStatus, type WorkingStatusProps } from './WorkingStatus.js';
export { WebSearchCard, type WebSearchCardProps, type WebSearchSource } from './WebSearchCard.js';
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
export { ArtifactCard, type ArtifactCardProps, type ArtifactKind } from './ArtifactCard.js';
export { ChatBubble } from './Message.js';
export { HearthPulse, type HearthPulseProps, type PulseVariant } from './HearthPulse.js';
export {
  HearthAvatar,
  AVATAR_STATES,
  AVATAR_COLORWAYS,
  type HearthAvatarProps,
  type AvatarState,
  type AvatarColorway,
} from './HearthAvatar.js';

export {
  GearIcon,
  LaptopIcon,
  PairIcon,
  UnpairIcon,
  DownloadIcon,
  SignOutIcon,
  RenameIcon,
  PinIcon,
  PinnedIcon,
  ArchiveIcon,
  DeleteIcon,
  SearchIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  NewChatIcon,
  ClockIcon,
  SidebarIcon,
  PanelRightIcon,
  ShieldIcon,
  MenuIcon,
  CopyIcon,
  RegenerateIcon,
  EditIcon,
  AttachIcon,
  ToolsIcon,
  PlugIcon,
  PlusIcon,
  SendIcon,
  CheckIcon,
  GuardIcon,
  StopIcon,
  OverflowIcon,
  HelpIcon,
  StatusDot,
  type IconProps,
  type StatusDotProps,
} from './icons.js';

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
  RunGlyph,
  StopGlyph,
  PauseGlyph,
  PlayGlyph,
  ArchiveGlyph,
  TrashGlyph,
  ChevronRightGlyph,
  ChevronDownGlyph,
  LaptopGlyph,
  NetworkGlyph,
  ClockGlyph,
  CloudGlyph,
  SubscriptionGlyph,
  CheckGlyph,
  SideWideGlyph,
  SideNarrowGlyph,
  PanelClosedGlyph,
  PanelOpenGlyph,
  MarketGlyph,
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
  RetryGlyph,
  EditGlyph,
  AttachPlusGlyph,
  LockClosedGlyph,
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
  CursorGlyph,
  ScrollGlyph,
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
  CompactGlyph,
  GlobeGlyph,
  LevelManualGlyph,
  LevelAutoGlyph,
  LevelSkipGlyph,
  IntegrationsGlyph,
  SkillsGlyph,
  UpdateGlyph,
  DownloadGlyph,
  ProgressGlyph,
  RestartGlyph,
  ServerGlyph,
  WinMinGlyph,
  WinMaxGlyph,
  WinRestoreGlyph,
  WinCloseGlyph,
  TurnMark,
  MaskedGlyph,
  type GlyphProps,
  setIconSet,
  type IconSvgs,
} from './shell-icons.js';

export {
  NavHeader,
  NavRow,
  SettingsTitle,
  SettingsCard,
  SettingsHeader,
  SettingsSection,
  HelpTip,
  SettingsSearch,
  SettingsSelect,
  ToggleRow,
  InfoRow,
  ModeChip,
  SettingsButton,
} from './settings.js';

export { LiveStatus, type LiveStatusProps } from './LiveStatus.js';
export { FileChip } from './FileChip.js';
export { DescribedImage, type DescribedImageProps } from './DescribedImage.js';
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
export { ChatIcon, CHAT_ICON_NAMES, setChatIconSet, type ChatIconName } from './chat-icons.js';
export { ShellConfirm, type ShellConfirmProps } from './ShellConfirm.js';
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
  anchorFrom,
  type MenuAnchor,
} from './ShellMenu.js';
export { SidebarRowMetrics, type SidebarRowHeights } from './SidebarRowMetrics.js';
export * from './UnknownPart.js';

export {
  ModelBrowser,
  ModelBrowserRow,
  ModelHeader,
  ModelTile,
  ModelStat,
} from './ModelBrowser.js';
