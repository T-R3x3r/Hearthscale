/**
 * The apps' settings, `<data>/app-settings.json`: the values the person
 * set for the settings each app's manifest declares, kept by the platform
 * and never by the app. A setting the person has not set holds its
 * manifest default. A kept value that the manifest no longer declares, or
 * whose schema it no longer fits, is not a value of the app, and the
 * app's next change drops it. A change that moves a value is framed as
 * `settings.changed`. Changes are written one after another, and a file
 * that does not parse stops the boot with its path.
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import {
  schemaProblem,
  type Manifest,
  type PlatformEvent,
  type SettingValue,
  type SettingValues,
} from '@hearthscale/contract';
import { Refusal } from '../authority/principals.ts';
import { atomicWrite, saveFailure, serialQueue } from '../tools/write.ts';
import type { AppCatalogue } from './catalogue.ts';

type Declared = NonNullable<Manifest['settings']>;

interface AppSettingsOptions {
  file: string;
  catalogue: AppCatalogue;
  emit(event: PlatformEvent): void;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValue(value: unknown): value is SettingValue {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

export class AppSettings {
  /** The values the person set, by app and setting. */
  private kept: Record<string, SettingValues> = {};
  private readonly writes = serialQueue();

  constructor(private readonly options: AppSettingsOptions) {}

  async load(): Promise<void> {
    const { file } = this.options;
    if (!existsSync(file)) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readFile(file, 'utf8'));
    } catch (e) {
      throw new Error(`${file} does not parse: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!isObject(parsed)) throw new Error(`${file} holds no settings by app`);
    for (const [app, values] of Object.entries(parsed)) {
      if (!isObject(values) || !Object.values(values).every(isValue)) {
        throw new Error(`${file}: "${app}" holds no setting values`);
      }
    }
    this.kept = parsed as Record<string, SettingValues>;
  }

  /** Every setting an app declares, with the value the person set or its
   *  default. */
  values(app: string): SettingValues {
    return this.current(app, this.declared(app).settings);
  }

  /** Changes the settings a patch names and answers every setting's
   *  value. A name the app does not declare, or a value its schema
   *  refuses, refuses the whole patch. */
  async set(app: string, body: unknown): Promise<SettingValues> {
    const { name, settings } = this.declared(app);
    const set = isObject(body) && isObject(body.set) ? body.set : null;
    if (!set) throw new Refusal('invalid', 'the body is { set: { <setting>: <value> } }');
    const { properties } = settings.schema;
    for (const [key, value] of Object.entries(set)) {
      const property = Object.hasOwn(properties, key) ? properties[key] : undefined;
      if (!property) throw new Refusal('invalid', `${name} declares no setting "${key}"`);
      const problem = schemaProblem(property, value, `the value of "${key}"`);
      if (problem) throw new Refusal('invalid', problem);
    }
    return this.writes(async () => {
      const before = this.current(app, settings);
      const held = this.keptOf(app);
      const kept: SettingValues = {};
      for (const [key, property] of Object.entries(properties)) {
        const value = Object.hasOwn(set, key) ? set[key] : held.get(key);
        if (isValue(value) && schemaProblem(property, value) === null) kept[key] = value;
      }
      const next = { ...this.kept, [app]: kept };
      await this.save(next);
      this.kept = next;
      const values = this.current(app, settings);
      if (JSON.stringify(values) !== JSON.stringify(before)) {
        this.options.emit({ type: 'settings.changed', app, values });
      }
      return values;
    });
  }

  /** Drops what the person set for an app, with the rest it left behind. */
  async forget(app: string): Promise<void> {
    await this.writes(async () => {
      if (!Object.hasOwn(this.kept, app)) return;
      const { [app]: _dropped, ...next } = this.kept;
      await this.save(next);
      this.kept = next;
    });
  }

  /** The settings an app declares, or the refusal of an app that is not
   *  installed or declares none. */
  private declared(app: string): { name: string; settings: Declared } {
    const manifest = this.options.catalogue.manifest(app);
    if (!manifest) throw new Refusal('not-found', `no app "${app}"`);
    if (!manifest.settings) throw new Refusal('not-found', `${manifest.name} declares no settings`);
    return { name: manifest.name, settings: manifest.settings };
  }

  /** What the person set for an app, as a map with no inherited keys. */
  private keptOf(app: string): Map<string, SettingValue> {
    return new Map(Object.hasOwn(this.kept, app) ? Object.entries(this.kept[app]!) : []);
  }

  private current(app: string, settings: Declared): SettingValues {
    const kept = this.keptOf(app);
    const values: SettingValues = {};
    for (const [key, property] of Object.entries(settings.schema.properties)) {
      const value = kept.get(key);
      values[key] =
        value !== undefined && schemaProblem(property, value) === null ? value : property.default;
    }
    return values;
  }

  private async save(state: Record<string, SettingValues>): Promise<void> {
    const { file } = this.options;
    await atomicWrite(file, `${JSON.stringify(state, null, 2)}\n`).catch((e: unknown) => {
      throw saveFailure(e, file);
    });
  }
}
