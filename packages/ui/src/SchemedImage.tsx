import type { ImgHTMLAttributes } from 'react';
import { perScheme, type Schemed } from '@hearthscale/contract';

/**
 * A picture that is one image for both colour schemes, or one per scheme.
 * A pair renders both images, and the root's `data-theme` hides the one
 * for the other scheme, so a change of scheme swaps them with no script
 * and a server render carries both.
 * @category Media
 */
export function SchemedImage({
  src,
  className,
  ...rest
}: { src: Schemed<string> } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'>) {
  const { light, dark } = perScheme(src);
  if (light === dark) return <img src={light} className={className} {...rest} />;
  const worn = (only: string) => (className ? `${className} ${only}` : only);
  return (
    <>
      <img src={light} className={worn('hs-light-only')} {...rest} />
      <img src={dark} className={worn('hs-dark-only')} {...rest} />
    </>
  );
}
