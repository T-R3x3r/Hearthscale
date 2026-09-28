/**
 * The renderer's client of the platform: the shared client package over a
 * transport the main process provides, so this window's attachment token
 * and its one event stream never leave main. One client per window.
 */
import { connect } from '@hearthscale/client';
import { relayTransport } from '../../shared/relay.ts';

export const client = connect({ transport: relayTransport(window.hearthscale.platform) });
