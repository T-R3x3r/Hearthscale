import {
  SidebarItem,
  Avatar,
  StatusDot,
  NewChatIcon,
  SearchIcon,
  ChevronUpIcon,
} from '@hearthscale/ui';

const rail: React.CSSProperties = {
  width: 280,
  background: 'var(--side)',
  paddingBlock: 10,
  borderRadius: 10,
  border: '1px solid var(--line)',
};

/** The rows at the top of the sidebar. */
export function TopRows() {
  return (
    <div style={rail}>
      <SidebarItem icon={<NewChatIcon size={18} stroke="var(--fg3)" />} label="New chat" />
      <SidebarItem icon={<SearchIcon size={18} stroke="var(--fg3)" />} label="Search conversations" />
    </div>
  );
}

/** The footer rows: device presence and the account. Both carry a detail line. */
export function FooterRows() {
  return (
    <div style={rail}>
      <SidebarItem
        icon={<StatusDot on ring />}
        label="Mac mini (living room)"
        detail="Online · 2 models"
      />
      <SidebarItem
        icon={<Avatar name="Simon Wagenführer" email="simon.wagenfuehrer@gmail.com" />}
        label="simon.wagenfuehrer@gmail.com"
        trailing={<ChevronUpIcon stroke="var(--fg3)" />}
      />
    </div>
  );
}

/** No device paired, and New chat disabled mid-generation. */
export function States() {
  return (
    <div style={rail}>
      <SidebarItem icon={<NewChatIcon size={18} stroke="var(--fg3)" />} label="New chat" disabled />
      <SidebarItem icon={<StatusDot on={false} />} label="No device paired" detail="Pair one to chat" />
    </div>
  );
}
