/// <reference types="vite/client" />

/** The daemon as the main process reports it. */
type DaemonState = import('../../main/daemon.ts').DaemonState;
/** The Server app as the main process supervises it. */
type ServerAppState = import('../../main/server-app.ts').ServerAppState;
/** The update flow's whole state, as the main process holds it. */
type UpdateState = import('../../main/updates.ts').UpdateState;
type LoginState = import('../../main/login-start.ts').LoginState;
/** A theme folder as the loader read it, its lint failures included. */
type ThemeData = import('../../shared/theme.ts').ThemeData;

interface Window {
  /** Exposed by the shell's preload. */
  hearthscale: import('../../preload/index.ts').Bridge;
  /** Exposed by the preload of the window an app's note shows in. */
  overlay: import('../../preload/overlay.ts').OverlayBridge;
  /** Exposed by the preload of the window of a Server on another
   *  computer. */
  serverWindow: import('../../preload/server.ts').ServerWindowBridge;
}
