/**
 * The page of an app's note over other programs: the note the main
 * process sends, in the look the window wears, its height told back so
 * the window fits it.
 */
import { StrictMode, useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { OverlayNote, ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';
import type { ShownNote } from '../../preload/overlay.ts';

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
  const a = note.appearance;
  return (
    <ThemeRoot
      theme={a?.scheme ?? 'system'}
      themeCss={a?.theme}
      palettes={a ? { [a.scheme]: a.colourway } : undefined}
      className="hs-overlay-page"
      style={a?.fontApp ? ({ '--font-app': a.fontApp } as CSSProperties) : undefined}
    >
      {a && a.fontFaces !== '' && <style>{a.fontFaces}</style>}
      <OverlayNote
        app={note.app}
        title={note.title}
        text={note.text}
        onDismiss={() => window.overlay.dismiss()}
      />
    </ThemeRoot>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Note />
  </StrictMode>,
);
