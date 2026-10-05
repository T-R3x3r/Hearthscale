/**
 * The renderer's client of the platform: the shared client package over a
 * transport the main process provides, so this window's attachment token
 * and its one event stream never leave main. One client per window; a
 * view the window frames calls through the same transport.
 */
import { connect } from '@hearthscale/client';
import { relayTransport } from '../../shared/relay.ts';

export const transport = relayTransport(window.hearthscale.platform);

export const client = connect({ transport });
