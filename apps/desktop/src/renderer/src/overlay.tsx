/**
 * The page of an app's note over other programs: the note the main
 * process sends, in the look the window wears, its height told back so
 * the window fits it.
 */
import { StrictMode, useEffect, useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { OverlayNote } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import type { ShownNote } from '../../preload/overlay.ts';
import { WornRoot } from './worn-root.tsx';

function Note() {
  const [note, setNote] = useState<ShownNote | null>(null);
  useEffect(() => window.overlay.onNote(setNote), []);
  useLayoutEffect(() => {
    const page = document.querySelector('.hs-overlay-page');
    if (!page) return;
    const tell = () => window.overlay.fit(Math.ceil(page.getBoundingClientRect().height));
    const observer = new ResizeObserver(tell);
    observer.observe(page);
    return () => observer.disconnect();
  }, [note]);
  if (!note) return null;
  return (
    <WornRoot appearance={note.appearance} className="hs-overlay-page">
      <OverlayNote
        app={note.app}
        title={note.title}
        text={note.text}
        onDismiss={() => window.overlay.dismiss()}
      />
    </WornRoot>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Note />
  </StrictMode>,
);
