import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  deleteConversation,
  getAdminAccess,
  getRuntimeConfig,
  listConversations,
  listDevices,
  updateConversation,
  type ConversationSummary,
  type DeviceSummary,
} from './api.ts';
import { MOBILE_QUERY } from './media.ts';
import { useRelay, type RelayInferenceMessage, type RelayStatus } from './chat/useRelay.ts';

/**
 * Session-scoped product data, mounted once by AppShell.
 *
 * The conversation sidebar lives on every route and every page header shows
 * the relay state, so devices, conversations and the broker socket belong to
 * the shell, not to ChatPage. The socket stays open across route changes;
 * ChatPage registers itself as the consumer of inference messages while it
 * is mounted.
 */

export interface RelayHandlers {
  onMessage: (message: RelayInferenceMessage) => void;
  onDisconnect: () => void;
  onProtocolError: (message: string) => void;
}

interface AppData {
  devices: DeviceSummary[] | null;
  onlineDevices: DeviceSummary[];
  deviceError: string | null;

  conversations: ConversationSummary[] | null;
  nextCursor: string | null;
  sidebarError: string | null;
  refreshConversations: () => Promise<void>;
  loadMoreConversations: () => Promise<void>;
  renameConversation: (id: string, title: string) => Promise<boolean>;
  setConversationPinned: (id: string, pinned: boolean) => Promise<void>;
  archiveConversation: (id: string) => Promise<boolean>;
  removeConversation: (id: string) => Promise<boolean>;

  /**
   * Whether this account may open `/admin`. `null` while the check is in
   * flight, so the nav never flashes an entry it is about to withdraw. This is
   * presentation only — every admin route is gated again on the server.
   */
  isAdmin: boolean | null;

  relayStatus: RelayStatus;
  relaySendChat: ReturnType<typeof useRelay>['sendChat'];
  relaySendAnswer: ReturnType<typeof useRelay>['sendAnswer'];
  relayCancel: ReturnType<typeof useRelay>['cancel'];
  relayReconnect: () => void;
  registerRelayHandlers: (handlers: RelayHandlers) => () => void;
  runtimeError: string | null;

  /** True while a generation is streaming; the sidebar locks navigation. */
  generationActive: boolean;
  setGenerationActive: (active: boolean) => void;

  settingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;

  /**
   * Sidebar state, owned here so the page headers can drive it: expanded vs
   * rail on desktop/tablet (persisted), open vs hidden drawer on phones
   * (always starts hidden).
   */
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}

const AppDataContext = createContext<AppData | null>(null);

export function useAppData(): AppData {
  const data = useContext(AppDataContext);
  if (!data) throw new Error('useAppData outside AppDataProvider');
  return data;
}

const SIDEBAR_MODE_KEY = 'hs-sidebar';

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [devices, setDevices] = useState<DeviceSummary[] | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [sidebarError, setSidebarError] = useState<string | null>(null);
  const [brokerUrl, setBrokerUrl] = useState<string | null | undefined>(undefined);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [generationActive, setGenerationActive] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpenState] = useState(
    () =>
      !window.matchMedia(MOBILE_QUERY).matches && localStorage.getItem(SIDEBAR_MODE_KEY) !== 'rail',
  );

  const setSidebarOpen = useCallback((open: boolean) => {
    setSidebarOpenState(open);
    // The drawer state on phones is ephemeral; only the desktop rail persists.
    if (!window.matchMedia(MOBILE_QUERY).matches) {
      localStorage.setItem(SIDEBAR_MODE_KEY, open ? 'full' : 'rail');
    }
  }, []);

  // Entering phone width with the sidebar expanded would drop a full-screen
  // drawer over the content; start closed instead.
  useEffect(() => {
    const media = window.matchMedia(MOBILE_QUERY);
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setSidebarOpenState(false);
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const refreshDevices = useCallback(async () => {
    const result = await listDevices();
    if (!result.ok) {
      setDeviceError(result.error);
      setDevices((current) => current ?? []);
      return;
    }
    setDevices(result.data.devices);
    setDeviceError(null);
  }, []);

  const refreshConversations = useCallback(async () => {
    const result = await listConversations({ limit: 50 });
    if (!result.ok) {
      setSidebarError(result.error);
      setConversations((current) => current ?? []);
      return;
    }
    setConversations(result.data.conversations);
    setNextCursor(result.data.nextCursor);
    setSidebarError(null);
  }, []);

  const loadMoreConversations = useCallback(async () => {
    if (!nextCursor) return;
    const result = await listConversations({ limit: 50, cursor: nextCursor });
    if (!result.ok) {
      setSidebarError(result.error);
      return;
    }
    setConversations((current) => [...(current ?? []), ...result.data.conversations]);
    setNextCursor(result.data.nextCursor);
    setSidebarError(null);
  }, [nextCursor]);

  useEffect(() => {
    void getRuntimeConfig().then((result) => {
      if (result.ok) {
        setBrokerUrl(result.data.brokerWebSocketUrl);
      } else {
        setBrokerUrl(null);
        setRuntimeError(result.error);
      }
    });
    // Once per session. A failure resolves to "not an admin", which only ever
    // hides a link — the routes themselves answer 403 regardless.
    void getAdminAccess().then((result) => setIsAdmin(result.ok && result.data.admin));
    void refreshConversations();
    void refreshDevices();
    // Presence comes from a Postgres mirror the broker writes, so polling is
    // the intended mechanism — no socket needed for device state.
    const deviceTimer = setInterval(() => void refreshDevices(), 5_000);
    return () => clearInterval(deviceTimer);
  }, [refreshConversations, refreshDevices]);

  const renameConversation = useCallback(async (id: string, title: string) => {
    const result = await updateConversation(id, { title });
    if (!result.ok) {
      setSidebarError(result.error);
      return false;
    }
    setConversations(
      (current) => current?.map((item) => (item.id === id ? { ...item, title } : item)) ?? [],
    );
    return true;
  }, []);

  const setConversationPinned = useCallback(async (id: string, pinned: boolean) => {
    // Optimistic: a pin toggle that waits on the network feels broken.
    setConversations(
      (current) => current?.map((item) => (item.id === id ? { ...item, pinned } : item)) ?? [],
    );
    const result = await updateConversation(id, { pinned });
    if (!result.ok) {
      setSidebarError(result.error);
      setConversations(
        (current) =>
          current?.map((item) => (item.id === id ? { ...item, pinned: !pinned } : item)) ?? [],
      );
    }
  }, []);

  const archiveConversation = useCallback(async (id: string) => {
    const result = await updateConversation(id, { archived: true });
    if (!result.ok) {
      setSidebarError(result.error);
      return false;
    }
    setConversations((current) => current?.filter((item) => item.id !== id) ?? []);
    return true;
  }, []);

  const removeConversation = useCallback(async (id: string) => {
    const result = await deleteConversation(id);
    if (!result.ok) {
      setSidebarError(result.error);
      return false;
    }
    setConversations((current) => current?.filter((item) => item.id !== id) ?? []);
    return true;
  }, []);

  const handlersRef = useRef<RelayHandlers | null>(null);
  const relay = useRelay(brokerUrl, {
    onMessage: (message) => handlersRef.current?.onMessage(message),
    onDisconnect: () => handlersRef.current?.onDisconnect(),
    onProtocolError: (message) => handlersRef.current?.onProtocolError(message),
  });

  const registerRelayHandlers = useCallback((handlers: RelayHandlers) => {
    handlersRef.current = handlers;
    return () => {
      if (handlersRef.current === handlers) handlersRef.current = null;
    };
  }, []);

  const onlineDevices = useMemo(() => (devices ?? []).filter((device) => device.online), [devices]);

  const value = useMemo<AppData>(
    () => ({
      devices,
      onlineDevices,
      deviceError,
      conversations,
      nextCursor,
      sidebarError,
      refreshConversations,
      loadMoreConversations,
      renameConversation,
      setConversationPinned,
      archiveConversation,
      removeConversation,
      isAdmin,
      relayStatus: relay.status,
      relaySendChat: relay.sendChat,
      relaySendAnswer: relay.sendAnswer,
      relayCancel: relay.cancel,
      relayReconnect: relay.reconnect,
      registerRelayHandlers,
      runtimeError,
      generationActive,
      setGenerationActive,
      settingsOpen,
      openSettings: () => setSettingsOpen(true),
      closeSettings: () => setSettingsOpen(false),
      sidebarOpen,
      setSidebarOpen,
    }),
    [
      devices,
      onlineDevices,
      deviceError,
      conversations,
      nextCursor,
      sidebarError,
      refreshConversations,
      loadMoreConversations,
      renameConversation,
      setConversationPinned,
      archiveConversation,
      removeConversation,
      isAdmin,
      relay.status,
      relay.sendChat,
      relay.sendAnswer,
      relay.cancel,
      relay.reconnect,
      registerRelayHandlers,
      runtimeError,
      generationActive,
      settingsOpen,
      sidebarOpen,
      setSidebarOpen,
    ],
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}
