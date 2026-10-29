/**
 * What an app's backend heard of its triggers. A backend whose `activate`
 * holds `hearing(names)` logs each fire of those triggers as one line of
 * the daemon's local log, with the trigger's name, its kind and the data
 * it fired with; `heard` reads those lines back, oldest first.
 */
import { logLines } from './attach.ts';
import type { Daemon } from './daemon.ts';
import { until } from './extensions.ts';

/** One fire a backend heard, and when it logged it. */
export interface Heard {
  at: string;
  name: string;
  kind: string;
  data: unknown;
}

/** The lines of an `activate` body that register a handler for each
 *  trigger named, logging each fire it hears. */
export function hearing(names: string[]): string {
  return `for (const name of ${JSON.stringify(names)}) {
      ctx.triggers.on(name, (data, trigger) => {
        void ctx.log('info', 'heard ' + JSON.stringify({ name, kind: trigger.kind, data }));
      });
    }`;
}

/** Every fire an app's backend logged with `hearing`, of one trigger when
 *  `name` is given. */
export function heard(daemon: Daemon, app: string, name?: string): Heard[] {
  const line = new RegExp(`^(\\S+) \\S+\\s+\\[app:${app}\\] heard (.*)$`);
  return logLines(daemon.dataRoot).flatMap((text) => {
    const found = line.exec(text);
    if (!found) return [];
    const fire = JSON.parse(found[2]!) as Omit<Heard, 'at'>;
    return name === undefined || fire.name === name ? [{ at: found[1]!, ...fire }] : [];
  });
}

/** The fires of one trigger after the first `from`, once at least `count`
 *  of them arrived and `quietMs` more passed, so a fire too many shows.
 *  When they do not arrive, the failure carries what the daemon logged of
 *  the app's backend, the JS host, the fence and the boot. */
export async function heardAfter(
  daemon: Daemon,
  app: string,
  name: string,
  from: number,
  count: number,
  quietMs = 800,
): Promise<Heard[]> {
  try {
    await until(
      `${count} fires of ${app}/${name}`,
      async () => heard(daemon, app, name).length >= from + count,
      20_000,
    );
  } catch (e) {
    const logged = logLines(daemon.dataRoot).filter(
      (line) =>
        !line.includes('] heard ') &&
        [`[app:${app}]`, '[jshost]', '[fence]', '[boot]'].some((source) => line.includes(source)),
    );
    throw new Error(`${(e as Error).message}\nthe daemon logged:\n${logged.join('\n')}`);
  }
  await new Promise((r) => setTimeout(r, quietMs));
  return heard(daemon, app, name).slice(from);
}
