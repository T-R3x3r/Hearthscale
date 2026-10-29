/**
 * The battery's charge as Windows states it, through
 * `GetSystemPowerStatus`: none where the system has no battery or does
 * not know its charge.
 */
import { createRequire } from 'node:module';
import type * as Koffi from 'koffi';

/** The size of `SYSTEM_POWER_STATUS`: four bytes, then two DWORDs. */
const STATUS_BYTES = 12;
/** The bit of `BatteryFlag` that says the system has no battery, which
 *  its value for a state Windows does not know, 255, holds too. */
const NO_BATTERY = 128;

let status: ((buffer: Buffer) => number) | null = null;

export async function battery(): Promise<number | null> {
  if (!status) {
    const koffi = createRequire(import.meta.url)('koffi') as typeof Koffi;
    const get = koffi.load('kernel32.dll').func('int __stdcall GetSystemPowerStatus(void *status)');
    status = (buffer) => get(buffer) as number;
  }
  const buffer = Buffer.alloc(STATUS_BYTES);
  if (status(buffer) === 0) return null;
  const flag = buffer.readUInt8(1);
  const percent = buffer.readUInt8(2);
  if ((flag & NO_BATTERY) !== 0 || percent > 100) return null;
  return percent / 100;
}
