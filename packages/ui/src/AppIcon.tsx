import { UiIcon } from './ui-icons.js';

export interface AppIconProps {
  /** The picture's address; null draws the role's mark. */
  src: string | null;
  size: number;
  /** The mark of an app with a window, of a plugin or of a connector,
   *  drawn while there is no picture. */
  role?: 'app' | 'plugin' | 'connector';
}

const MARK = { app: 'app', plugin: 'plugin', connector: 'connectors' } as const;

/**
 * An app's own icon, from a picture the host loaded out of the app's
 * package, or the app mark while there is none: before it loads, and for
 * an app whose manifest declares no icon. Its whole look is
 * `.hs-app-icon` in the stylesheet.
 * @category Status
 */
export function AppIcon({ src, size, role = 'app' }: AppIconProps) {
  return (
    <span className="hs-app-icon" style={{ width: size, height: size }}>
      {src ? <img src={src} alt="" /> : <UiIcon name={MARK[role]} size={size} />}
    </span>
  );
}
