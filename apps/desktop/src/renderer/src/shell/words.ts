/**
 * The words the shell builds its sentences from: a list, a count, a date,
 * whether an app's backend runs, the kind of a package, the sensors and
 * actions, and the words a failed request is shown in. A missing
 * connection, an account service out of reach and an engine still
 * starting say so plainly, and every other failure keeps the platform's
 * own sentence.
 */
import {
  manifestKind,
  type AppEnvironment,
  type Manifest,
  type Sensor,
  type SensorAct,
  type SensorUse,
} from '@hearthscale/contract';
import { ClientError } from '@hearthscale/client';
import { remoteMessage } from './remote-error.ts';

/** Items as a sentence reads them: "a", "a and b", "a, b and c". */
export function listed(items: string[]): string {
  return items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** A count and its noun: "1 tool", "3 tools"; `many` where the plural is
 *  not the noun and an s. */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** What the person calls a place: its folder's name, or the device. */
export function placeName(place: { path?: string }): string {
  if (place.path === undefined) return 'This device';
  const trimmed = place.path.replace(/[\\/]+$/, '');
  return (
    trimmed.slice(Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\')) + 1) || trimmed
  );
}

/** A date as its day and its month. */
export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** The kind of a package as its page names it. */
export function kindWords(manifest: Manifest): string {
  return { app: 'App', headless: 'Headless app', connector: 'Connector' }[manifestKind(manifest)];
}

/** Whether an app's backend runs, and since what time of day. */
export function runningWords(environment: AppEnvironment | null): string {
  return environment?.host
    ? `Running since ${new Date(environment.host.since).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`
    : 'Not running';
}

const OFFLINE_WORDS = 'Hearthscale could not reach the internet. Check the connection.';
const ACCOUNT_OFFLINE_WORDS =
  'The Hearthscale account service could not be reached. Check the connection, or try again later.';
const ENGINE_WAITING_WORDS = 'This device’s engine has not answered yet.';

/** Whether a failure says a host could not be reached. The platform's own
 *  fetch and the engine's client each have their words for it. */
function unreachable(message: string): boolean {
  return /did not resolve|fetch failed|error sending request|dns error|ENOTFOUND|ECONNREFUSED/i.test(
    message,
  );
}

const sentence = (text: string) => {
  const trimmed = text.trim();
  const opened = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?…]$/.test(opened) ? opened : `${opened}.`;
};

export function problemWords(e: unknown): string {
  const message = remoteMessage(e);
  return unreachable(message) ? OFFLINE_WORDS : sentence(message);
}

/** The words of a failed call to Hearthscale's account service, which
 *  names that service when it is out of reach, as other sites may load. */
export function accountWords(e: unknown): string {
  return unreachable(remoteMessage(e)) ? ACCOUNT_OFFLINE_WORDS : problemWords(e);
}

/** The words of a failed call to this computer's engine, which answers
 *  unavailable while it starts. */
export function engineWords(e: unknown): string {
  return e instanceof ClientError && e.code === 'unavailable' && !unreachable(e.message)
    ? ENGINE_WAITING_WORDS
    : problemWords(e);
}

/** Each sensor and action as Settings names it. */
export const SENSOR_TITLES: Record<Sensor, string> = {
  'capture.microphone': 'Microphone',
  'capture.system-sound': 'Sound the device plays',
  'capture.program-sound': 'Sound of other apps',
  'capture.screen': 'Screen',
  'capture.window': 'Windows of other apps',
  'capture.camera': 'Camera',
  'desktop.context': 'What other programs show',
  'desktop.around': 'Text around the cursor',
  'desktop.actions': 'Typing into programs',
  'desktop.overlay': 'Notes and panels over other apps',
  'input.controller': 'Game controllers',
  'system.state': 'State of the device',
};

/** What an app does with each sensor or action, after its name. */
export const SENSOR_USES: Record<Sensor, string> = {
  'capture.microphone': 'uses your microphone',
  'capture.system-sound': 'uses the sound your device plays',
  'capture.program-sound': 'uses the sound of another app',
  'capture.screen': 'uses your screen',
  'capture.window': 'uses a window of another app',
  'capture.camera': 'uses your camera',
  'desktop.context': 'reads what other programs show',
  'desktop.around': 'reads the text around the cursor',
  'desktop.actions': 'types into a program',
  'desktop.overlay': 'shows a note or a panel over your other apps',
  'input.controller': 'reads your game controllers',
  'system.state': 'reads the state of your device',
};

/** Each app and what it uses now, once each: "Notes uses your
 *  microphone". */
export function sensingWords(uses: SensorUse[], nameOf: (app: string) => string): string[] {
  return [...new Set(uses.map((u) => `${nameOf(u.app)} ${SENSOR_USES[u.sensor]}`))];
}

export const SENSOR_ACTS: Record<SensorAct, string> = {
  started: 'started',
  stopped: 'stopped',
  read: 'read',
  acted: 'used',
  refused: 'refused',
};
