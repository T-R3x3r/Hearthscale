/**
 * An installed app's own icon in the scheme on screen, or the mark of its
 * kind when its manifest declares none; and the icon of a surface it
 * places in a tab, or its app's.
 */
import { manifestKind, perScheme, type AppRecord } from '@hearthscale/contract';
import { AppIcon, useScheme } from '@hearthscale/ui';
import { useAppPicture } from './appPicture.ts';

/** The mark of an app's kind, which shows where it declares no icon; an
 *  app in error, whose kind is not known, wears the app's. */
function roleOf(app: AppRecord) {
  return app.state !== 'error' && manifestKind(app.manifest) === 'headless' ? 'headless' : 'app';
}

export function AppMark({ app, size }: { app: AppRecord; size: number }) {
  const scheme = useScheme();
  const icon = app.manifest.icon;
  const src = useAppPicture(app.id, app.content, icon ? perScheme(icon)[scheme] : null);
  return <AppIcon src={src} size={size} role={roleOf(app)} />;
}

export function SurfaceMark({
  app,
  surface,
  size,
}: {
  app: AppRecord;
  surface: string;
  size: number;
}) {
  const scheme = useScheme();
  const icon = app.manifest.surfaces?.find((s) => s.id === surface)?.icon;
  const src = useAppPicture(app.id, app.content, icon ? perScheme(icon)[scheme] : null);
  return icon ? (
    <AppIcon src={src} size={size} role={roleOf(app)} />
  ) : (
    <AppMark app={app} size={size} />
  );
}
