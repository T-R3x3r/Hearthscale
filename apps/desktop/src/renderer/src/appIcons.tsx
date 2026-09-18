/**
 * An app's own mark: the `icon.svg` or `icon.png` its manifest names,
 * fetched once per app from the platform with the bearer token and drawn
 * in full colour as an image, at the size of the role mark it stands in
 * for, so an app looks the same here as on its Marketplace card. A
 * manifest that names no icon draws that role mark instead.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { AppManifest } from '@hearthscale/contract';
import { request } from './api.ts';

const cache = new Map<string, Promise<string | null>>();

/** One file out of an app's own folder, as a data URL: the fixed names the
 *  platform lets out — the manifest's icon, and what is under `assets/`. */
export function fetchAppAsset(id: string, icon: string): Promise<string | null> {
  const key = `${id}/${icon}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = request(`/app/${id}/ui/${icon}`)
      .then(async (res) => {
        if (!res.ok) return null;
        const blob = await res.blob();
        return new Promise<string | null>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        });
      })
      .catch(() => null);
    cache.set(key, pending);
  }
  return pending;
}

export function AppIcon({
  manifest,
  size,
  mark,
}: {
  manifest: Pick<AppManifest, 'id' | 'icon'>;
  size: number;
  /** The role mark drawn where the manifest names no icon. */
  mark: ReactNode;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const { id, icon } = manifest;
  useEffect(() => {
    if (!icon) {
      setSrc(null);
      return;
    }
    let live = true;
    void fetchAppAsset(id, icon).then((answer) => {
      if (live) setSrc(answer);
    });
    return () => {
      live = false;
    };
  }, [id, icon]);
  return icon && src ? (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      style={{ display: 'block', borderRadius: '22%', objectFit: 'cover' }}
    />
  ) : (
    <>{mark}</>
  );
}
