/**
 * An installed app's own icon in the scheme on screen, or the app mark
 * when its manifest declares none; and a panel's own icon, or its app's.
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

export function PanelMark({ app, panel, size }: { app: AppRecord; panel: string; size: number }) {
  const icon = app.manifest.contributes?.panels?.find((p) => p.id === panel)?.icon ?? null;
  const src = useAppPicture(app.id, app.manifest.version, icon);
  return icon ? (
    <AppIcon src={src} size={size} role={app.manifest.contributes?.main ? 'app' : 'plugin'} />
  ) : (
    <AppMark app={app} size={size} />
  );
}
