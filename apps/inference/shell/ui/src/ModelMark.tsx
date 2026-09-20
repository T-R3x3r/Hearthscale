import { ModelAvatar } from '@hearthscale/ui';
import type { CatalogModel } from '@hearthscale/contract';

/** Publisher identity from the same catalogue every model surface consumes. */
export function ModelMark({ model, size = 15 }: { model: CatalogModel; size?: number }) {
  return <ModelAvatar identity={model.identity} size={size} />;
}
