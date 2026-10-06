import { useState, type ReactNode } from 'react';

/** A tab's own picture, `size` pixels square: a page's favicon or the
 *  mark a view gave its tab, and `fallback` while it fails to load.
 *  @category Surfaces */
export function TabPicture({
  src,
  size,
  fallback,
}: {
  src: string;
  size: number;
  fallback: ReactNode;
}) {
  const [dead, setDead] = useState<string | null>(null);
  return src !== dead ? (
    <img
      className="hs-panel-favicon"
      src={src}
      alt=""
      width={size}
      height={size}
      onError={() => setDead(src)}
    />
  ) : (
    fallback
  );
}
