/**
 * The shared contracts: the inference contract between the Server
 * (`hearthd`) and every requester, the platform's types, generated from
 * its Rust contract, the values and checks beside them, the app manifest's
 * rules, the view bridge, the Marketplace's rules, the performance
 * reports and the usage events.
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

/** The mDNS service a Server advertises itself under, its computer's name
 *  the record's user data, so a computer on its network finds it with no
 *  internet at all. */
export const MDNS_SERVICE = 'hearthscale-server';

export * from './control.ts';
export * from './names.ts';
export * from './model-settings.ts';
export * from './model-tasks.ts';
export * from './platform.ts';
export * from './manifest.ts';
export * from './session.ts';
export * from './view.ts';
export * from './market.ts';
export * from './file-kinds.ts';
export * from './compaction.ts';
export * from './schemas.ts';
export * from './reports.ts';
export * from './telemetry.ts';
