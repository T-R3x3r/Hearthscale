import { BrandMark, brandOfModel, brandOfPublisher } from '@hearthscale/ui';
import type { CatalogModel } from '@hearthscale/contract';

/** The maker's own mark beside a library model's name, where its
 *  publisher or its name states one. */
export function ModelMark({ model, size = 15 }: { model: CatalogModel; size?: number }) {
  const brand = brandOfPublisher(model.id.split('/')[0] ?? '') ?? brandOfModel(model.name);
  return brand ? <BrandMark brand={brand} size={size} /> : null;
}
