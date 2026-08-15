import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { clientDownloads, type ConversationSummary } from './api.ts';
import { useAppData } from './app-data.tsx';
import {
  ArchiveIcon,
  ChevronUpIcon,
  ClockIcon,
  CloseIcon,
  DeleteIcon,
  DownloadIcon,
  GearIcon,
  LaptopIcon,
  Mark,
  NewChatIcon,
  OverflowIcon,
  PairIcon,
  PinIcon,
  PinnedIcon,
  RenameIcon,
  SearchIcon,
  ShieldIcon,
  SidebarIcon,
  SignOutIcon,
  StatusDot,
} from '@hearthscale/ui';
import { useIsMobile } from './media.ts';
import { useAppPath } from './route-paths.tsx';
import { adminHomeHref } from '../surface.ts';

interface SidebarProps {
  userEmail: string;
  userName: string | null;
  currentConversationId: string | null;
  onSignOut: () => void;
}

interface ConversationGroup {
  label: string;
  items: ConversationSummary[];
}

/** Today / Yesterday / Previous 7 days / Previous 30 days / Older, by recency. */
function groupConversations(conversations: ConversationSummary[]): ConversationGroup[] {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const day = 86_400_000;
  const groups: ConversationGroup[] = [
    { label: 'Today', items: [] },
    { label: 'Yesterday', items: [] },
    { label: 'Previous 7 days', items: [] },
    { label: 'Previous 30 days', items: [] },
    { label: 'Older', items: [] },
  ];
  for (const conversation of conversations) {
    const age = startOfToday.getTime() - new Date(conversation.updatedAt).getTime();
    const bucket = age <= 0 ? 0 : age <= day ? 1 : age <= 7 * day ? 2 : age <= 30 * day ? 3 : 4;
    groups[bucket]?.items.push(conversation);
  }
  return groups.filter((group) => group.items.length > 0);
}

function initialsOf(name: string | null, email: string): string {
  const source = name?.trim() || email;
  const parts = source.split(/[\s.@_-]+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '?';
  const second = parts[1]?.[0] ?? '';
  return `${first}${second}`.toUpperCase();
}

export function Sidebar({ userEmail, userName, currentConversationId, onSignOut }: SidebarProps) {
  const navigate = useNavigate();
  const toApp = useAppPath();
  const data = useAppData();

  const isMobile = useIsMobile();
  const { sidebarOpen: open, setSidebarOpen } = data;
  const [query, setQuery] = useState('');
  const [accountOpen, setAccountOpen] = useState(false);
  const [recentOpen, setRecentOpen] = useState(false);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  const closeMenus = useCallback(() => {
    setAccountOpen(false);
    setRecentOpen(false);
    setMenu(null);
  }, []);

  // Any click that escaped a menu's own stopPropagation closes every menu;
  // Escape additionally abandons an in-progress rename.
  useEffect(() => {
    const dismiss = () => closeMenus();
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeMenus();
        setRenamingId(null);
      }
    };
    document.addEventListener('mousedown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [closeMenus]);

  const toggleSidebar = () => {
    setSidebarOpen(!open);
    setRecentOpen(false);
  };

  /** On phones the sidebar is an overlay; following a link must dismiss it. */
  const closeDrawer = () => {
    if (isMobile) setSidebarOpen(false);
  };

  const filtered = useMemo(() => {
    const list = data.conversations ?? [];
    const needle = query.trim().toLowerCase();
    if (needle === '') return list;
    return list.filter((conversation) => conversation.title.toLowerCase().includes(needle));
  }, [data.conversations, query]);

  const groups = useMemo(() => groupConversations(filtered), [filtered]);

  const pick = (id: string) => {
    if (data.generationActive || renamingId === id) return;
    closeMenus();
    closeDrawer();
    void navigate(toApp(`/chat/${id}`));
  };

  const startNew = () => {
    if (data.generationActive) return;
    closeMenus();
    closeDrawer();
    void navigate(toApp('/chat'));
  };

  const stopMouse = (event: MouseEvent) => event.stopPropagation();

  const startRename = (conversation: ConversationSummary) => {
    setMenu(null);
    setRenamingId(conversation.id);
    setRenameDraft(conversation.title);
  };

  const commitRename = async (id: string) => {
    const title = renameDraft.trim();
    setRenamingId(null);
    const current = data.conversations?.find((item) => item.id === id);
    if (!title || !current || title === current.title) return;
    await data.renameConversation(id, title);
  };

  const renameKeyDown = (event: KeyboardEvent<HTMLInputElement>, id: string) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void commitRename(id);
    }
    if (event.key === 'Escape') setRenamingId(null);
  };

  const archive = async (conversation: ConversationSummary) => {
    if (data.generationActive) return;
    setMenu(null);
    const archived = await data.archiveConversation(conversation.id);
    if (archived && conversation.id === currentConversationId) {
      void navigate(toApp('/chat'), { replace: true });
    }
  };

  const remove = async (conversation: ConversationSummary) => {
    if (data.generationActive) return;
    setMenu(null);
    if (!confirm(`Delete “${conversation.title}” and all of its messages?`)) return;
    const removed = await data.removeConversation(conversation.id);
    if (removed && conversation.id === currentConversationId) {
      void navigate(toApp('/chat'), { replace: true });
    }
  };

  const openItemMenu = (event: MouseEvent<HTMLButtonElement>, id: string) => {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    setMenu((current) =>
      current?.id === id
        ? null
        : {
            id,
            x: Math.round(rect.right + 6),
            y: Math.round(Math.min(rect.top - 6, window.innerHeight - 190)),
          },
    );
  };

  const devices = data.devices ?? [];
  const onlineDevice = devices.find((device) => device.online) ?? null;
  const deviceRow = onlineDevice ?? devices[0] ?? null;
  const downloads = clientDownloads();

  return (
    <>
      {/* Phone drawer backdrop */}
      {isMobile && open && (
        <div
          className="fixed inset-0 z-30"
          style={{ background: 'rgba(4,9,18,.5)' }}
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside
        data-sb={isMobile || open ? 'full' : 'rail'}
        className={
          isMobile
            ? `fixed inset-y-0 left-0 z-40 flex w-[280px] flex-col overflow-visible border-r py-[12px] pb-[10px] transition-transform duration-240 ${
                open ? 'translate-x-0' : '-translate-x-full'
              }`
            : 'relative z-20 flex w-[280px] shrink-0 flex-col overflow-visible border-r py-[12px] pb-[10px]'
        }
        style={{ background: 'var(--side)', borderColor: 'var(--line)', minHeight: 0 }}
      >
        {/* Header: the lockup — mark bottom-aligned in a 38px box with a 10px
          baseline inset, wordmark 1px below center. The geometry was tuned in
          the design study; do not eyeball-adjust it. On the rail the mark box
          doubles as the expand control. */}
        <div className="flex h-[38px] shrink-0 items-center">
          <div className="relative ml-[10px] size-[38px] shrink-0">
            <span className="absolute inset-0 flex items-end justify-center pb-[10px]">
              <Mark />
            </span>
            {!open && !isMobile && (
              <button
                type="button"
                onClick={toggleSidebar}
                title="Expand sidebar"
                className="group absolute inset-0 grid cursor-pointer place-items-center rounded-(--r-sm) border-0 opacity-0 hover:opacity-100"
                style={{ background: 'var(--side)' }}
              >
                <span
                  className="grid size-full place-items-center rounded-(--r-sm)"
                  style={{ color: 'var(--fg2)', background: 'var(--hover)' }}
                >
                  <SidebarIcon size={17} />
                </span>
              </button>
            )}
          </div>
          <span
            data-lbl="1"
            className="relative top-px whitespace-nowrap text-[16.5px] font-semibold tracking-[-0.015em]"
          >
            Hearthscale
          </span>
          {open && (
            <button
              data-lbl="1"
              type="button"
              onClick={toggleSidebar}
              title="Collapse sidebar"
              className="mr-2 ml-auto grid size-8 shrink-0 cursor-pointer place-items-center rounded-(--r-sm) border-0 bg-transparent hover:bg-(--hover) hover:text-(--fg)"
              style={{ color: 'var(--fg2)' }}
            >
              <SidebarIcon size={17} />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={startNew}
          disabled={data.generationActive}
          className="mx-2 mt-2 flex h-[38px] cursor-pointer items-center gap-3 rounded-(--r) border-0 bg-transparent px-2 text-left text-sm font-medium whitespace-nowrap hover:bg-(--hover) disabled:cursor-default disabled:opacity-50"
        >
          <span className="grid w-6 shrink-0 place-items-center">
            <NewChatIcon size={18} stroke="var(--fg3)" />
          </span>
          <span data-lbl="1" className="ml-px">
            New chat
          </span>
        </button>

        <div
          onClick={() => {
            if (!open) {
              setSidebarOpen(true);
              setRecentOpen(false);
            }
            searchRef.current?.focus();
          }}
          className="mx-2 mt-0.5 flex h-[38px] cursor-text items-center gap-3 rounded-(--r) px-2 hover:bg-(--hover)"
        >
          <span className="grid w-6 shrink-0 place-items-center">
            <SearchIcon size={18} stroke="var(--fg3)" />
          </span>
          <input
            ref={searchRef}
            data-lbl="1"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search conversations"
            aria-label="Search conversations"
            className="min-w-0 flex-1 border-0 bg-transparent text-[13.5px] outline-none"
          />
        </div>

        {!open && !isMobile && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setAccountOpen(false);
              setRecentOpen((current) => !current);
            }}
            onMouseDown={stopMouse}
            title="Recent chats"
            className="mx-2 mt-0.5 flex h-[38px] cursor-pointer items-center rounded-(--r) border-0 bg-transparent px-2 hover:bg-(--hover) hover:text-(--fg)"
            style={{ color: 'var(--fg2)' }}
          >
            <span className="grid w-6 shrink-0 place-items-center">
              <ClockIcon size={18} />
            </span>
          </button>
        )}

        {/* Conversation groups. Rendered whenever visible — including during
          the phone drawer's slide-out, so it does not empty mid-animation. */}
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2 pt-[14px] pb-1">
          {(open || isMobile) && (
            <div data-lbl="1">
              {data.conversations === null ? (
                <p className="px-2 text-xs" style={{ color: 'var(--fg3)' }}>
                  Loading conversations…
                </p>
              ) : groups.length === 0 ? (
                <p className="px-2 text-xs leading-5" style={{ color: 'var(--fg3)' }}>
                  {query.trim() !== ''
                    ? 'No conversations match your search.'
                    : 'Your first message will start a conversation.'}
                </p>
              ) : (
                groups.map((group) => (
                  <div key={group.label} className="mb-[14px]">
                    <p
                      className="mb-1 px-2 text-[11px] font-semibold tracking-[0.04em] whitespace-nowrap"
                      style={{ color: 'var(--fg3)' }}
                    >
                      {group.label}
                    </p>
                    {group.items.map((conversation) => (
                      <div key={conversation.id} className="relative">
                        <div
                          onClick={() => pick(conversation.id)}
                          className="flex cursor-pointer items-center gap-1.5 rounded-(--r) py-[7px] pr-1.5 pl-2 hover:bg-(--hover)"
                          style={
                            conversation.id === currentConversationId
                              ? { background: 'var(--hover)' }
                              : undefined
                          }
                        >
                          {renamingId === conversation.id ? (
                            <input
                              value={renameDraft}
                              onChange={(event) => setRenameDraft(event.target.value)}
                              onKeyDown={(event) => renameKeyDown(event, conversation.id)}
                              onBlur={() => void commitRename(conversation.id)}
                              onClick={stopMouse}
                              onMouseDown={stopMouse}
                              maxLength={120}
                              autoFocus
                              aria-label="Conversation title"
                              className="min-w-0 flex-1 rounded border px-[5px] py-px text-[13.5px] leading-[1.3] outline-none"
                              style={{
                                borderColor: 'var(--gold)',
                                background: 'var(--panel)',
                                color: 'var(--fg)',
                              }}
                            />
                          ) : (
                            <span className="min-w-0 flex-1 overflow-hidden text-[13.5px] leading-[1.3] text-ellipsis whitespace-nowrap">
                              {conversation.title}
                            </span>
                          )}
                          {conversation.pinned && renamingId !== conversation.id && <PinnedIcon />}
                          <button
                            type="button"
                            onClick={(event) => openItemMenu(event, conversation.id)}
                            onMouseDown={stopMouse}
                            title="More"
                            aria-label={`Options for ${conversation.title}`}
                            className="flex size-[22px] shrink-0 cursor-pointer items-center justify-center rounded border-0 bg-transparent p-0 opacity-55 hover:bg-(--line) hover:opacity-100"
                            style={{ color: 'var(--fg3)' }}
                          >
                            <OverflowIcon />
                          </button>
                        </div>

                        {menu?.id === conversation.id && (
                          <div
                            onMouseDown={stopMouse}
                            className="fixed z-60 w-[186px] rounded-(--r) border p-[5px]"
                            style={{
                              left: menu.x,
                              top: menu.y,
                              borderColor: 'var(--line)',
                              background: 'var(--panel)',
                              boxShadow: 'var(--shadow)',
                            }}
                          >
                            <MenuButton
                              icon={<RenameIcon stroke="var(--fg3)" strokeWidth={1.6} />}
                              onClick={() => startRename(conversation)}
                            >
                              Rename
                            </MenuButton>
                            <MenuButton
                              icon={<PinIcon stroke="var(--fg3)" />}
                              onClick={() => {
                                setMenu(null);
                                void data.setConversationPinned(
                                  conversation.id,
                                  !conversation.pinned,
                                );
                              }}
                            >
                              {conversation.pinned ? 'Unpin' : 'Pin'}
                            </MenuButton>
                            <MenuButton
                              icon={<ArchiveIcon stroke="var(--fg3)" />}
                              onClick={() => void archive(conversation)}
                            >
                              Archive
                            </MenuButton>
                            <div
                              className="mx-[3px] my-1 h-px"
                              style={{ background: 'var(--line)' }}
                            />
                            <MenuButton
                              icon={<DeleteIcon />}
                              danger
                              onClick={() => void remove(conversation)}
                            >
                              Delete
                            </MenuButton>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ))
              )}

              {data.nextCursor && query.trim() === '' && (
                <button
                  type="button"
                  onClick={() => void data.loadMoreConversations()}
                  className="w-full cursor-pointer rounded-(--r) border-0 bg-transparent px-2 py-[7px] text-left text-xs hover:bg-(--hover)"
                  style={{ color: 'var(--fg3)' }}
                >
                  Load older…
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer: device + account */}
        <div className="shrink-0 border-t pt-[10px]" style={{ borderColor: 'var(--line)' }}>
          {deviceRow ? (
            <div
              onClick={() => {
                closeMenus();
                closeDrawer();
                void navigate(toApp('/devices'));
              }}
              className="mx-2 flex h-[38px] cursor-pointer items-center gap-3 rounded-(--r) px-2 hover:bg-(--hover)"
            >
              <span className="grid w-6 shrink-0 place-items-center">
                <StatusDot on={deviceRow.online} ring />
              </span>
              <div data-lbl="1" className="min-w-0 flex-1">
                <p className="m-0 overflow-hidden text-[13px] font-medium text-ellipsis whitespace-nowrap">
                  {deviceRow.name ?? 'Unnamed device'}
                </p>
                <p
                  className="mt-px mb-0 font-mono text-[10px] tracking-[0.06em] uppercase whitespace-nowrap"
                  style={{ color: 'var(--fg3)' }}
                >
                  {deviceRow.online
                    ? `Online · ${deviceRow.models.length} model${deviceRow.models.length === 1 ? '' : 's'}`
                    : 'Offline'}
                </p>
              </div>
            </div>
          ) : (
            <div
              onClick={() => {
                closeMenus();
                closeDrawer();
                void navigate(toApp('/pair'));
              }}
              className="mx-2 flex h-[38px] cursor-pointer items-center gap-3 rounded-(--r) px-2 hover:bg-(--hover)"
            >
              <span className="grid w-6 shrink-0 place-items-center">
                <StatusDot on={false} />
              </span>
              <div data-lbl="1" className="min-w-0 flex-1">
                <p className="m-0 text-[13px] font-medium whitespace-nowrap">No device paired</p>
                <p
                  className="mt-px mb-0 font-mono text-[10px] tracking-[0.06em] uppercase whitespace-nowrap"
                  style={{ color: 'var(--fg3)' }}
                >
                  Pair one to chat
                </p>
              </div>
            </div>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                setRecentOpen(false);
                setAccountOpen((current) => !current);
              }}
              onMouseDown={stopMouse}
              className="mx-2 mt-1 flex h-[38px] w-[calc(100%-16px)] cursor-pointer items-center gap-3 rounded-(--r) border-0 bg-transparent px-2 text-left hover:bg-(--hover)"
            >
              <span
                className="grid size-6 shrink-0 place-items-center rounded-[5px] border text-[10.5px] font-semibold"
                style={{ background: 'var(--bubble)', borderColor: 'var(--line2)' }}
              >
                {initialsOf(userName, userEmail)}
              </span>
              <span
                data-lbl="1"
                className="min-w-0 flex-1 overflow-hidden text-[13px] text-ellipsis whitespace-nowrap"
                style={{ color: 'var(--fg2)' }}
              >
                {userEmail}
              </span>
              <span data-lbl="1">
                <ChevronUpIcon stroke="var(--fg3)" />
              </span>
            </button>

            {accountOpen && (
              <div
                onMouseDown={stopMouse}
                className="absolute bottom-[calc(100%+6px)] left-2 z-40 w-[264px] rounded-(--r) border p-1.5"
                style={{
                  background: 'var(--panel)',
                  borderColor: 'var(--line)',
                  boxShadow: 'var(--shadow)',
                }}
              >
                <AccountButton
                  icon={<GearIcon stroke="var(--fg3)" />}
                  onClick={() => {
                    closeMenus();
                    closeDrawer();
                    data.openSettings();
                  }}
                >
                  Settings
                </AccountButton>
                <AccountButton
                  icon={<LaptopIcon stroke="var(--fg3)" />}
                  onClick={() => {
                    closeMenus();
                    closeDrawer();
                    void navigate(toApp('/devices'));
                  }}
                >
                  Devices
                </AccountButton>
                <AccountButton
                  icon={<PairIcon stroke="var(--fg3)" />}
                  onClick={() => {
                    closeMenus();
                    closeDrawer();
                    void navigate(toApp('/pair'));
                  }}
                >
                  Pair a device
                </AccountButton>
                <AccountDownloadLink href={downloads.primary.href} />
                {/* A link, not a route: the console is its own host. Hidden
                    for everyone else as a courtesy — what actually gates it is
                    the server, not this condition. */}
                {data.isAdmin && <AccountAdminLink href={adminHomeHref()} />}
                <div className="mx-1 my-[5px] h-px" style={{ background: 'var(--line)' }} />
                <AccountButton
                  icon={<SignOutIcon stroke="var(--fg3)" />}
                  muted
                  onClick={() => {
                    closeMenus();
                    onSignOut();
                  }}
                >
                  Sign out
                </AccountButton>
              </div>
            )}
          </div>
        </div>

        {/* Recent chats popover for the collapsed rail */}
        {recentOpen && (
          <div
            onMouseDown={stopMouse}
            className="absolute top-[52px] left-[58px] z-50 max-h-[70vh] w-[292px] overflow-y-auto rounded-(--r-lg) border p-2"
            style={{
              borderColor: 'var(--line)',
              background: 'var(--panel)',
              boxShadow: 'var(--shadow)',
            }}
          >
            <div className="flex items-center gap-2 px-2 pt-1.5 pb-2.5">
              <p
                className="m-0 font-mono text-[10px] tracking-[0.14em] uppercase"
                style={{ color: 'var(--fg3)' }}
              >
                Recent
              </p>
              <button
                type="button"
                onClick={() => setRecentOpen(false)}
                aria-label="Close recent chats"
                className="ml-auto grid size-6 cursor-pointer place-items-center rounded border-0 bg-transparent hover:bg-(--hover) hover:text-(--fg)"
                style={{ color: 'var(--fg3)' }}
              >
                <CloseIcon size={13} />
              </button>
            </div>
            {groups.map((group) => (
              <div key={group.label} className="mb-2.5">
                <p
                  className="m-0 mb-[3px] px-2 text-[11px] font-semibold"
                  style={{ color: 'var(--fg3)' }}
                >
                  {group.label}
                </p>
                {group.items.map((conversation) => (
                  <div
                    key={conversation.id}
                    onClick={() => {
                      setRecentOpen(false);
                      pick(conversation.id);
                    }}
                    className="cursor-pointer overflow-hidden rounded-(--r-sm) px-2 py-[7px] text-[13.5px] text-ellipsis whitespace-nowrap hover:bg-(--hover)"
                  >
                    {conversation.title}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </aside>
    </>
  );
}

function MenuButton({
  icon,
  danger = false,
  onClick,
  children,
}: {
  icon: ReactNode;
  danger?: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full cursor-pointer items-center gap-[9px] rounded-(--r-sm) border-0 bg-transparent px-[9px] py-[7px] text-left text-[13px] whitespace-nowrap ${
        danger ? 'hover:bg-(--danger-soft)' : 'hover:bg-(--hover)'
      }`}
      style={{ color: danger ? 'var(--danger)' : 'var(--fg)' }}
    >
      {icon}
      {children}
    </button>
  );
}

function AccountButton({
  icon,
  muted = false,
  onClick,
  children,
}: {
  icon: ReactNode;
  muted?: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full cursor-pointer items-center gap-[9px] rounded-(--r-sm) border-0 bg-transparent px-2.5 py-2 text-left text-[13.5px] whitespace-nowrap hover:bg-(--hover)"
      style={muted ? { color: 'var(--fg2)' } : undefined}
    >
      {icon}
      {children}
    </button>
  );
}

/** Same row treatment, but a cross-origin link to the admin console. */
function AccountAdminLink({ href }: { href: string }) {
  return (
    <a
      href={href}
      className="flex w-full cursor-pointer items-center gap-[9px] rounded-(--r-sm) px-2.5 py-2 text-left text-[13.5px] whitespace-nowrap text-(--fg) no-underline hover:bg-(--hover)"
    >
      <ShieldIcon stroke="var(--fg3)" />
      Admin
    </a>
  );
}

/** Same row treatment as AccountButton, but a real download link. */
function AccountDownloadLink({ href }: { href: string }) {
  return (
    <a
      href={href}
      download
      className="flex w-full cursor-pointer items-center gap-[9px] rounded-(--r-sm) px-2.5 py-2 text-left text-[13.5px] whitespace-nowrap text-(--fg) no-underline hover:bg-(--hover)"
    >
      <DownloadIcon stroke="var(--fg3)" />
      Download the client
    </a>
  );
}
