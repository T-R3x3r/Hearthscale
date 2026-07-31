import {
  Menu,
  MenuItem,
  MenuSeparator,
  ArchiveIcon,
  DeleteIcon,
  DownloadIcon,
  GearIcon,
  LaptopIcon,
  PairIcon,
  PinIcon,
  RenameIcon,
  SignOutIcon,
} from '@hearthscale/ui';

/** The overflow menu on a conversation row. */
export function ConversationMenu() {
  return (
    <Menu>
      <MenuItem icon={<RenameIcon stroke="var(--fg3)" strokeWidth={1.6} />}>Rename</MenuItem>
      <MenuItem icon={<PinIcon stroke="var(--fg3)" />}>Pin</MenuItem>
      <MenuItem icon={<ArchiveIcon stroke="var(--fg3)" />}>Archive</MenuItem>
      <MenuSeparator />
      <MenuItem icon={<DeleteIcon />} danger>
        Delete
      </MenuItem>
    </Menu>
  );
}

/** The account menu above the sidebar footer — wider, and it ends in Sign out. */
export function AccountMenu() {
  return (
    <Menu width={264}>
      <MenuItem icon={<GearIcon stroke="var(--fg3)" />}>Settings</MenuItem>
      <MenuItem icon={<LaptopIcon stroke="var(--fg3)" />}>Devices</MenuItem>
      <MenuItem icon={<PairIcon stroke="var(--fg3)" />}>Pair a device</MenuItem>
      <MenuItem icon={<DownloadIcon stroke="var(--fg3)" />} href="/api/downloads/macos" download>
        Download the client
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={<SignOutIcon stroke="var(--fg3)" />} muted>
        Sign out
      </MenuItem>
    </Menu>
  );
}
