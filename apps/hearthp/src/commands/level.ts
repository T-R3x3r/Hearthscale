/**
 * `hearthscale level [app] [level] [--confirm]`: without an app, the global
 * level and every app that sets its own; with an app, its level; with a
 * level, sets it. `global` makes the app follow the global level again.
 * Bypass all permissions prints its warning and changes nothing without
 * `--confirm`.
 */
import {
  PERMISSION_LEVEL_LABELS,
  bypassWarning,
  type PermissionLevel,
} from '@hearthscale/contract';
import { withDaemon } from './daemon.ts';

/** The level names a person types. */
const NAMES: Record<string, PermissionLevel> = {
  supervised: 'manual',
  auto: 'auto',
  full: 'skip',
  bypass: 'bypass',
};

export async function level(
  dataRoot: string,
  app: string | undefined,
  name: string | undefined,
  confirm: boolean,
): Promise<void> {
  if (name !== undefined && name !== 'global' && !(name in NAMES)) {
    throw new Error(`no level "${name}"; one of ${[...Object.keys(NAMES), 'global'].join(', ')}`);
  }
  await withDaemon(dataRoot, async ({ client }) => {
    if (app === undefined) {
      const state = await client.levels.get();
      console.log(`global: ${PERMISSION_LEVEL_LABELS[state.global]}`);
      for (const [id, held] of Object.entries(state.apps))
        console.log(`${id}: ${PERMISSION_LEVEL_LABELS[held]}`);
      if (state.autoUnavailable) console.log(`Auto is unavailable: ${state.autoUnavailable}`);
      return;
    }
    if (name === undefined) {
      const state = await client.levels.get();
      const held = state.apps[app];
      console.log(
        `${app}: ${held ? PERMISSION_LEVEL_LABELS[held] : `${PERMISSION_LEVEL_LABELS[state.global]} (the global level)`}`,
      );
      return;
    }
    const next = name === 'global' ? null : NAMES[name]!;
    if (next === 'bypass' && !confirm) {
      const record = await client.apps.get(app);
      const warning = bypassWarning(record.manifest.name);
      console.log(`${warning.title}\n\n${warning.body}\n\nRun it again with --confirm to set it.`);
      process.exitCode = 1;
      return;
    }
    const state = await client.levels.set(app, next);
    const held = state.apps[app];
    console.log(
      `${app}: ${held ? PERMISSION_LEVEL_LABELS[held] : `${PERMISSION_LEVEL_LABELS[state.global]} (the global level)`}`,
    );
  });
}
