/**
 * When everything of an app that lies over other programs, its notes and
 * its views, stays out of sight: while the window shows the person a
 * request or a sheet that asks them something, as its page reports, and
 * while a system dialog this process opened is open. The one rule every
 * window over other programs follows.
 */

let asking = false;
let dialogs = 0;
const hearers = new Set<(covered: boolean) => void>();

/** Whether everything over other programs stays out of sight now. */
export function covered(): boolean {
  return asking || dialogs > 0;
}

function tell(): void {
  for (const hear of hearers) hear(covered());
}

/** Hears each change of the cover. */
export function onCover(hear: (covered: boolean) => void): void {
  hearers.add(hear);
}

/** Whether the window shows a request or a sheet that asks the person. */
export function windowAsks(on: boolean): void {
  if (asking === on) return;
  asking = on;
  tell();
}

/** A system dialog, while which everything over other programs stays out
 *  of sight. */
export async function whileDialog<T>(dialog: Promise<T>): Promise<T> {
  dialogs += 1;
  if (dialogs === 1) tell();
  try {
    return await dialog;
  } finally {
    dialogs -= 1;
    if (dialogs === 0) tell();
  }
}
