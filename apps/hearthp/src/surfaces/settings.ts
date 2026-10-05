/**
 * An app's settings as a window reads and changes them: every value
 * (`GET /apps/:id/settings`), a change of some (`PATCH`, `SettingsPatch`),
 * and a button of a settings group, which calls the app's tool with `{}`
 * (`POST /apps/:id/settings/tools/:tool`). The schema and the groups are
 * the manifest's, on the app's record.
 */
import { Hono } from 'hono';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { AppSettings } from '../apps/settings.ts';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { AppCalls } from './app-calls.ts';

interface SettingsRoutesOptions {
  apps: AppCatalogue;
  settings: AppSettings;
  calls: AppCalls;
}

export function settingsRoutes(options: SettingsRoutesOptions): Hono<{ Variables: Variables }> {
  const { apps, settings, calls } = options;
  const app = new Hono<{ Variables: Variables }>();

  app.get('/:id/settings', scoped('surface'), (c) => c.json(settings.values(c.req.param('id'))));

  app.patch('/:id/settings', scoped('surface'), async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    return c.json(await settings.set(c.req.param('id'), body));
  });

  app.post('/:id/settings/tools/:tool', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    const tool = c.req.param('tool');
    const manifest = apps.manifest(id);
    const button = manifest?.settings?.layout
      ?.flatMap((group) => group.items)
      .find((item) => item.kind === 'tool' && item.tool === tool);
    if (!manifest || button?.kind !== 'tool') {
      throw new Refusal('not-found', `${manifest?.name ?? id} has no settings button for ${tool}`);
    }
    return c.json(
      await calls.answer(id, tool, {}, { label: button.title, signal: c.req.raw.signal }),
    );
  });

  return app;
}
