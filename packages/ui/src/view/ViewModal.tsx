import { useEscape } from '../escape.js';
import { ViewFrame, type ModalHost, type TabViewTarget, type ViewSource } from './ViewFrame.js';

/**
 * A view in a modal over its tile: a scrim that dims the tile, and over it
 * the view, which fills the tile on a clear plate and draws its own box.
 * The requests that float over the tile draw above it. Escape closes it
 * while its tile takes the keys.
 * @category Chat
 */
export function ViewModal({
  target,
  source,
  modal,
  keyed,
}: {
  target: TabViewTarget;
  source: ViewSource;
  /** Opens another modal in its place, and closes it. */
  modal: Required<ModalHost>;
  /** The modal's tile is the one the keys go to. */
  keyed: boolean;
}) {
  useEscape(() => {
    if (keyed) modal.close();
  });
  return (
    <div className="hs-view-modal">
      <ViewFrame target={target} source={source} modal={modal} />
    </div>
  );
}
