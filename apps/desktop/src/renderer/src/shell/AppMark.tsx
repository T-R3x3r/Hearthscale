/**
 * An installed app's own icon in the scheme on screen, or the app mark
 * when its manifest declares none.
 */
import { perScheme, type AppRecord } from '@hearthscale/contract';
import { AppIcon, useScheme } from '@hearthscale/ui';
import { useAppPicture } from './appPicture.ts';

export function AppMark({ app, size }: { app: AppRecord; size: number }) {
  const scheme = useScheme();
  const icon = app.manifest.icon;
  const src = useAppPicture(app.id, app.manifest.version, icon ? perScheme(icon)[scheme] : null);
  return <AppIcon src={src} size={size} role={app.manifest.contributes?.main ? 'app' : 'plugin'} />;
}
