/**
 * The icons a documentation page or its sidebar may name: Remix Icon names
 * in front matter, `meta.json` and card directives, drawn from the same
 * path table as the shell's own glyphs. `hearthscale` is the mark itself
 * in the brand's gold, `hearthscale-mono` the mark in the text colour.
 * The table names every icon the documentation may use; a name outside
 * it draws nothing and throws, so a typo shows in the build.
 */
import { Mark } from '../Logo.js';
import { REMIX } from '../remix-paths.js';

/** Declares a docs icon for `scripts/remix-icons.mjs`, which reads the
 *  names out of this file. */
const docsIcon = (name: string): string => name;

export const DOCS_ICONS = new Set([
  docsIcon('align-left'),
  docsIcon('alert-line'),
  docsIcon('apps-2-line'),
  docsIcon('apps-fill'),
  docsIcon('arrow-left-line'),
  docsIcon('arrow-right-line'),
  docsIcon('book-open-line'),
  docsIcon('chat-3-line'),
  docsIcon('computer-line'),
  docsIcon('check-line'),
  docsIcon('checkbox-circle-line'),
  docsIcon('close-circle-line'),
  docsIcon('cpu-line'),
  docsIcon('download-2-line'),
  docsIcon('expand-up-down-line'),
  docsIcon('external-link-line'),
  docsIcon('file-text-line'),
  docsIcon('folder-line'),
  docsIcon('global-line'),
  docsIcon('hashtag'),
  docsIcon('information-line'),
  docsIcon('keyboard-line'),
  docsIcon('layout-line'),
  docsIcon('lightbulb-line'),
  docsIcon('link'),
  docsIcon('lock-line'),
  docsIcon('palette-line'),
  docsIcon('plug-line'),
  docsIcon('rocket-line'),
  docsIcon('server-line'),
  docsIcon('settings-3-line'),
  docsIcon('shield-check-line'),
  docsIcon('store-2-line'),
  docsIcon('terminal-line'),
  docsIcon('thumb-down-line'),
  docsIcon('thumb-up-line'),
  docsIcon('time-line'),
  docsIcon('user-line'),
]);

/** A documentation icon by name, at `size`. @category Docs */
export function DocsIcon({ name, size = 16 }: { name: string; size?: number }) {
  if (name === 'hearthscale') return <Mark width={size} height={Math.round(size * 0.8)} />;
  if (name === 'hearthscale-mono')
    return <Mark width={size} height={Math.round(size * 0.8)} mono />;
  const d = REMIX[name];
  if (!d || !DOCS_ICONS.has(name)) throw new Error(`docs: no icon named "${name}"`);
  return (
    <svg className="hs-glyph" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} fill="currentColor" />
    </svg>
  );
}
