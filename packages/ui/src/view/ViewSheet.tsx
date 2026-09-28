import { useEffect } from 'react';
import { IconButton } from '../Button.js';
import { CloseGlyph } from '../shell-icons.js';
import { ViewFrame, type ViewSource, type ViewTarget } from './ViewFrame.js';

export interface ViewSheetProps {
  target: ViewTarget;
  source: ViewSource;
  /** The view's title as its manifest declares it. */
  title: string;
  onClose: () => void;
}

/**
 * A view over the inner window, in its fullscreen placement: a bar with
 * the view's title and a close control above the frame. The close control
 * takes the focus, and Escape closes it. Renders inside the inner window,
 * which it covers.
 * @category Chat
 */
export function ViewSheet({ target, source, title, onClose }: ViewSheetProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="hs-view-sheet" role="dialog" aria-label={title}>
      <div className="hs-view-sheet-bar">
        <span className="hs-view-sheet-title">{title}</span>
        <IconButton aria-label="Close" size="sm" autoFocus onClick={onClose}>
          <CloseGlyph />
        </IconButton>
      </div>
      <div className="hs-view-sheet-body">
        <ViewFrame target={target} source={source} mode="fullscreen" />
      </div>
    </div>
  );
}
