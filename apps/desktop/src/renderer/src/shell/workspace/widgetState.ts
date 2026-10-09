/**
 * The state each view saved with `hearthscale/ui/set-widget-state`, kept in
 * `localStorage` under a key of the view's place: `tab:<tab>` for a view
 * that fills a tab. A view loaded again, after its surface was discarded or
 * after a restart, starts with the state it saved last. The state of a
 * place that is gone goes with it.
 */
import type { WidgetStateHost } from '@hearthscale/ui';

const PREFIX = 'shell:widget:';

/** The kept state of one place, read when a view asks for it, and the
 *  keeping of a new one. */
export function widgetStateOf(key: string): WidgetStateHost {
  return {
    get value() {
      const text = localStorage.getItem(PREFIX + key);
      return text === null ? null : (JSON.parse(text) as unknown);
    },
    save: (state) => localStorage.setItem(PREFIX + key, JSON.stringify(state)),
  };
}

/** Lets go of the state of every place `kept` no longer names. */
export function pruneWidgetStates(kept: (key: string) => boolean): void {
  for (let at = localStorage.length - 1; at >= 0; at--) {
    const name = localStorage.key(at);
    if (name?.startsWith(PREFIX) && !kept(name.slice(PREFIX.length))) {
      localStorage.removeItem(name);
    }
  }
}
