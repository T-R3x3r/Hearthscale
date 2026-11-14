/**
 * The usage events as the window hands them to the main process: an
 * event of the desktop's set with its own properties. The main process
 * adds the id, the time, the installation and the properties every
 * desktop event carries, and checks the whole against the contract.
 */
import type { DesktopEvent } from '@hearthscale/contract';

/** The properties the main process sets on every desktop event. */
export const COMMON_PROPERTIES = [
  'app_version',
  'os',
  'os_version',
  'arch',
  'device_id',
  'account_id',
] as const;
type Common = (typeof COMMON_PROPERTIES)[number];

/** The events only the main process records: the installation, its starts
 *  and its time, and the account's links, which it reads from the
 *  platform. */
export const MAIN_EVENTS = [
  'installation_created',
  'app_started',
  'app_updated',
  'app_usage',
  'account_linked',
  'account_unlinked',
] as const;

type Own<P> = P extends unknown ? Omit<P, Common> : never;

type Recorded<E> = E extends DesktopEvent
  ? { event: E['event']; properties: Own<E['properties']> }
  : never;

/** One event the window records. */
export type DesktopRecord = Recorded<DesktopEvent>;

/** Where the person started a link to an account. */
export type LinkPlace = Extract<DesktopRecord, { event: 'account_linked' }>['properties']['method'];

/** What Settings → Privacy reads of this installation's usage events. */
export interface UsageState {
  sharing: boolean;
  /** The events that wait to be sent, oldest first, as they will leave. */
  queue: DesktopEvent[];
  /** The last events sent, newest first, as they left. */
  sent: DesktopEvent[];
}
