/**
 * The options of a capture as the platform passes them on, read alike by
 * the window page and the main process: each source takes its own, and
 * any other is refused.
 */
import type { Sensor } from '@hearthscale/contract';
import { PART, RATE } from './sound.ts';

/** A source of captures, as its sensor names it. */
export type CaptureSource = Extract<Sensor, `capture.${string}`>;

/** The longest wait a timer holds, in milliseconds; a longer one fires at
 *  once. */
export const TIMER_MOST_MS = 2 ** 31 - 1;

/** The pause between two pictures unless the app names one, and the
 *  shortest it may name. */
const FRAME_MS = 1000;
const FRAME_LEAST_MS = 250;

/** The shortest and the longest part of sound an app may name. */
const PART_LEAST_MS = 50;
const PART_MOST_MS = 500;

/** The quality of each JPEG picture, out of 100. */
export const JPEG_QUALITY = 80;

/** The options each source takes. */
const OPTIONS: Record<CaptureSource, readonly string[]> = {
  'capture.microphone': ['device', 'echo', 'part'],
  'capture.system-sound': ['device', 'part'],
  'capture.program-sound': ['device'],
  'capture.screen': ['device', 'interval', 'region'],
  'capture.window': ['device', 'interval'],
  'capture.camera': ['device', 'interval'],
};

/** The fields the platform adds to every start. */
const NAMED = ['capture', 'source'];

/** A capture's source, refused unless it takes every option it is
 *  given. */
export function sourceOf(args: Record<string, unknown>): CaptureSource {
  const source = args.source as CaptureSource;
  const takes = OPTIONS[source];
  if (!takes) throw new Error(`"${String(source)}" is not captured here`);
  const other = Object.keys(args).find((key) => !NAMED.includes(key) && !takes.includes(key));
  if (other !== undefined) {
    throw new Error(`"${other}" is not an option of ${source.slice('capture.'.length)}`);
  }
  return source;
}

/** The device a capture names; undefined where it names none. */
export function deviceOf(args: Record<string, unknown>): string | undefined {
  if (args.device === undefined) return undefined;
  if (typeof args.device !== 'string' || !args.device) {
    throw new Error('"device" is the id of a device that devices lists');
  }
  return args.device;
}

/** The samples of a part of sound an app names in milliseconds. */
export function partOf(value: unknown): number {
  if (value === undefined) return PART;
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < PART_LEAST_MS ||
    value > PART_MOST_MS
  ) {
    throw new Error(
      `"part" is a whole number of milliseconds from ${PART_LEAST_MS} to ${PART_MOST_MS}`,
    );
  }
  return (value * RATE) / 1000;
}

/** The pause between two pictures an app names, no shorter than the
 *  shortest it may name. */
export function intervalOf(value: unknown): number {
  if (value === undefined) return FRAME_MS;
  if (typeof value !== 'number' || !(value <= TIMER_MOST_MS)) {
    throw new Error(`"interval" is a number of milliseconds, at most ${TIMER_MOST_MS}`);
  }
  return Math.max(FRAME_LEAST_MS, value);
}
