/**
 * The documentation chrome: a static band holding the lockup, linking home.
 * It carries no state and no handler, because a documentation page ships no
 * script.
 */
// The design system's index registers the avatar rig on `window` when it is
// imported, and the Node prerender has no window; the source file is imported
// on its own.
import { Lockup } from '../../../../packages/ui/src/Logo.tsx';

export function DocsHeader() {
  return (
    <header className="docs-nav">
      <a href="/" aria-label="Hearthscale home">
        <Lockup />
      </a>
    </header>
  );
}
