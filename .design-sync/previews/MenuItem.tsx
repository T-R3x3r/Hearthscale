import {
  Menu,
  MenuItem,
  MenuSeparator,
  ArchiveIcon,
  DeleteIcon,
  DownloadIcon,
  GearIcon,
  PinIcon,
  RenameIcon,
  SignOutIcon,
} from '@hearthscale/ui';

/** Every kind of item, in one menu — icons tinted --fg3. */
export function AllKinds() {
  return (
    <Menu width={220}>
      <MenuItem icon={<RenameIcon stroke="var(--fg3)" strokeWidth={1.6} />}>Rename</MenuItem>
      <MenuItem icon={<GearIcon stroke="var(--fg3)" />}>Settings</MenuItem>
      <MenuItem icon={<DownloadIcon stroke="var(--fg3)" />} href="/api/downloads/macos" download>
        Download the client
      </MenuItem>
      <MenuItem icon={<SignOutIcon stroke="var(--fg3)" />} muted>
        Sign out
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={<DeleteIcon />} danger>
        Delete
      </MenuItem>
    </Menu>
  );
}

/** Plain actions with no destructive item. */
export function Actions() {
  return (
    <Menu>
      <MenuItem icon={<RenameIcon stroke="var(--fg3)" strokeWidth={1.6} />}>Rename</MenuItem>
      <MenuItem icon={<PinIcon stroke="var(--fg3)" />}>Pin</MenuItem>
      <MenuItem icon={<ArchiveIcon stroke="var(--fg3)" />}>Archive</MenuItem>
    </Menu>
  );
}

/** Without icons — allowed, but the product prefers a glyph on every row. */
export function TextOnly() {
  return (
    <Menu width={160}>
      <MenuItem>Rename</MenuItem>
      <MenuItem>Pin</MenuItem>
      <MenuItem>Archive</MenuItem>
    </Menu>
  );
}
