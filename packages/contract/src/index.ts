/**
 * The shared contracts: the inference contract between the Server
 * (`hearthd`) and every requester, the platform's types, generated from
 * its Rust contract, the values and checks beside them, the app manifest's
 * rules, the view bridge, the Marketplace's rules, the performance
 * reports, the install reports and the usage events.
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

/** ALPN a peer the Server has not let in dials to ask again. */
export const KNOCK_ALPN = 'hearthscale/knock/1';

/** The mDNS service a Server advertises itself under, its computer's name
 *  the record's user data, so a computer on its network finds it with no
 *  internet at all. */
export const MDNS_SERVICE = 'hearthscale-server';

/** The header that names an embedding or ranking request's priority,
 *  `batch` for work no person waits on. A header keeps the request's body
 *  one that every Server of this major takes. */
export const PRIORITY_HEADER = 'x-hearthscale-priority';

/** The Server's folder in the product's folder of the system's per-user
 *  data. */
export const INFERENCE_FOLDER = 'inference';

/** The keychain entry of the inference token the Server mints, and the
 *  owner-only file in the Server's folder that holds it on Linux. */
export const INFERENCE_TOKEN_SERVICE = 'hearthscale';
export const INFERENCE_TOKEN_ACCOUNT = 'inference-token';
export const INFERENCE_TOKEN_FILE = 'token';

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
export * from './install-reports.ts';
export * from './recommend.ts';
export * from './telemetry.ts';
