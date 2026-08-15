/**
 * The inference contract: the single shared boundary between the inference
 * client (Rust/Tauri) and every requester (desktop, webapp, mobile).
 *
 * Versioned, and versioned loudly: a peer speaking an older major version is
 * told so in the handshake response; it must never fail as if it had never
 * connected. Required fields are never added to existing messages.
 */
export const CONTRACT_VERSION = '0.1.0';

export * from './generation.ts';
export * from './control.ts';
