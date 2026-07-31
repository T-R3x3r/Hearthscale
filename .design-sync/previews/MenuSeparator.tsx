import { Menu, MenuItem, MenuSeparator, ArchiveIcon, DeleteIcon, PinIcon, RenameIcon } from '@hearthscale/ui';

/** Its only job: fencing the destructive item off from everything above it. */
export function BeforeDelete() {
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
