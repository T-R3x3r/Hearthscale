/**
 * The shared contracts: the inference contract between the Server
 * (`hearthd`) and every requester, the session API between the platform
 * daemon and every surface, the app manifest, the workspace a window
 * reports, the app channel, the realm bridge, the view bridge, the
 * Marketplace's entries and the performance reports.
 *
 * Versioned, and versioned loudly: a peer speaking another major version is
 * told so in the handshake response; it must never fail as if it had never
 * connected. From the public launch on, required fields are never added to
 * existing messages; before it, both sides change in the same commit and
 * the major stays.
 */
export const CONTRACT_VERSION = '5.0.0';

/** Well-known loopback port for same-machine discovery. Never the
 *  directory service: local use must work with no account and no internet. */
export const LOOPBACK_PORT = 7283;

/** ALPN for the identical protocol served over iroh streams. */
export const IROH_ALPN = 'hearthscale/contract/5';

export * from './control.ts';
export * from './model-settings.ts';
export * from './model-tasks.ts';
export * from './manifest.ts';
export * from './session.ts';
export * from './events.ts';
export * from './workspace.ts';
export * from './channel.ts';
export * from './bridge.ts';
export * from './view.ts';
export * from './market.ts';
export * from './file-kinds.ts';
export * from './compaction.ts';
export * from './schemas.ts';
export * from './reports.ts';
