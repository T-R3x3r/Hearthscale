/**
 * Pictures out of an app's own package, such as its icon, as object URLs:
 * fetched once per app version and name, and kept for the window's
 * lifetime.
 */
import { useEffect, useState } from 'react';
import { client } from '../platform.ts';

const held = new Map<string, Promise<string>>();

/** The address of a picture of an app's package. */
export function appPicture(app: string, version: string, name: string): Promise<string> {
  const key = `${app}@${version}/${name}`;
  const known = held.get(key);
  if (known) return known;
  const url = client.apps
    .file(app, name)
    .then(({ bytes, mediaType }) =>
      URL.createObjectURL(new Blob([bytes as BlobPart], { type: mediaType })),
    );
  url.catch(() => held.delete(key));
  held.set(key, url);
  return url;
}

/** A picture of an app's package; null until it arrives, and for none. */
export function useAppPicture(app: string, version: string, name: string | null): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(null);
    if (!name) return;
    let live = true;
    void appPicture(app, version, name).then(
      (url) => {
        if (live) setSrc(url);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [app, version, name]);
  return src;
}
