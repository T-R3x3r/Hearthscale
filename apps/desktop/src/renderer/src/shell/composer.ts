/**
 * What each chat on screen runs on and at: the model of each kind its app
 * uses, the picker's choices for its conversation, the thinking level of
 * its model, the words of a model still loading, and the app's permission
 * level with a change the platform refused; the places of the file index
 * its search may keep to; and the app's own model of a kind, which a
 * view's model slot chooses.
 */
import { useEffect, useState } from 'react';
import {
  loadingWords,
  reasoningOn,
  type AppRecord,
  type EffectiveModel,
  type IndexPlace,
  type ModelKind,
  type PermissionLevel,
  type Reasoning,
} from '@hearthscale/contract';
import type { ModelPickerKind, SearchPlaces } from '@hearthscale/ui';
import { client } from '../platform.ts';
import { holds } from './paths.ts';
import { pairedServers, usePairedAsks } from './pairedAsks.ts';
import { levelChanged, settingChanged } from './telemetry.ts';
import { placeName, problemWords } from './words.ts';
import type { MemoryState } from './memory.ts';
import type { PlatformState } from './platform.ts';
import type { SessionsState } from './sessions.tsx';

/** What one chat's composer shows of its models: one picker entry per
 *  kind, the pick, the download of a card this computer's Server has not
 *  downloaded or the ask of a paired Server for a card it has not, the
 *  cards asked for, the thinking level of the model its next turn runs
 *  on, and the words of the model its next turn waits on. */
export interface ChatModels {
  kinds: ModelPickerKind[];
  pick(kind: ModelKind, card: string): void;
  download(card: string): void;
  asked: string[];
  thinking?: ChatThinking;
  waiting?: string;
}

/** The levels a conversation's model thinks at, the one its next turn
 *  thinks at and the one the default stands for, each null where its
 *  provider names none of them, whether the conversation picked a level of
 *  its own, and the pick, null for the default; only for a model with two
 *  levels or more. */
export interface ChatThinking {
  levels: Reasoning[];
  level: Reasoning | null;
  byDefault: Reasoning | null;
  picked: boolean;
  pick(level: Reasoning | null): void;
}

/** Whether an app's agent lists `file_search` among its tools: the named
 *  agent whose key is `agent`, or the default agent, keyed `agent`. */
export function searchesFiles(app: AppRecord, agent = 'agent'): boolean {
  const definition = agent === 'agent' ? app.manifest.agent : app.manifest.agents?.[agent];
  return definition?.tools?.includes('file_search') ?? false;
}

/** Gives a conversation read access to a folder of the file index that
 *  none of its roots holds, as attaching the folder read-only does, so its
 *  search reaches the place. */
export async function givePlace(session: string, place: string): Promise<void> {
  const [places, record] = await Promise.all([client.index.places(), client.sessions.get(session)]);
  const path = places.find((p) => p.id === place)?.path;
  if (path !== undefined && !record.roots.some((root) => holds(root.path, path))) {
    await client.sessions.attachRoot(session, path, 'read');
  }
}

export function useComposer({
  platform,
  sessions,
  memory,
}: {
  platform: PlatformState;
  sessions: SessionsState;
  memory: MemoryState;
}) {
  const { levels, models, loads, refreshModels, sessions: rows } = platform;
  const { selSession } = sessions;
  const { memory: held, setMemory } = memory;
  const { asked, ask } = usePairedAsks(models, platform.subscribeTurn);
  const [places, setPlaces] = useState<IndexPlace[]>([]);
  useEffect(() => {
    // A place that leaves the index leaves the picks of the new
    // conversations, as the platform clears it from the saved ones.
    const keep = (listed: IndexPlace[]) => {
      setPlaces(listed);
      const gone = (place?: string) => place !== undefined && !listed.some((p) => p.id === place);
      setMemory((m) =>
        Object.values(m).some((held) => gone(held.place))
          ? Object.fromEntries(
              Object.entries(m).map(([key, held]) => [
                key,
                gone(held.place) ? { ...held, place: undefined } : held,
              ]),
            )
          : m,
      );
    };
    const read = () => void client.index.places().then(keep, () => {});
    read();
    return platform.subscribeTurn((event) => {
      if (event.type === 'index.changed') read();
    });
  }, [platform.subscribeTurn]);
  /** The words of a level change a composer asked for and the platform
   *  refused, with the app, the conversation it was asked in and the
   *  app's level in force then; they stand until the next pick or until
   *  that level moves. */
  const [levelRefused, setLevelRefused] = useState<{
    app: string;
    session: string | null;
    from: PermissionLevel | null;
    words: string;
  } | null>(null);
  /** Sets an app's level from the composer of a conversation, or from the
   *  page of the conversation on screen. */
  const setAppLevel = (
    app: string,
    next: PermissionLevel | null,
    session: string | null = selSession,
  ) => {
    setLevelRefused(null);
    const from = levels && (levels.apps[app] ?? levels.global);
    void client.levels
      .set(app, next)
      .then(() => levelChanged(true, next))
      .catch((e: unknown) => setLevelRefused({ app, session, from, words: problemWords(e) }));
  };
  useEffect(() => {
    if (!levels) return;
    setLevelRefused((r) => (r && (levels.apps[r.app] ?? levels.global) !== r.from ? null : r));
  }, [levels]);

  /** A refused level change of an app, shown only in the conversation it
   *  was asked in. */
  const refusedIn = (app: string, session: string | null) =>
    levelRefused?.app === app && levelRefused.session === session ? levelRefused.words : undefined;

  /** The models a chat of an app on one of its conversations runs, one
   *  entry per kind: its agent's first, then each kind its manifest
   *  names. The agent's kind reads the conversation, or the new one's own
   *  pick kept under `key`; every other kind reads the app's own. */
  const modelsOf = (app: AppRecord, session: string | null, key: string): ChatModels => {
    const agentKind = app.manifest.agent?.model.kind;
    const row = session ? rows.find((s) => s.id === session) : undefined;
    const draftCard = held[key]?.model;
    // What the conversation runs on, as the daemon chose it: the session's
    // own answer; for a new one, the card picked for it, else the app's.
    const effective: EffectiveModel | undefined = row
      ? row.effective
      : draftCard
        ? { card: draftCard, source: 'session' }
        : agentKind
          ? models?.appEffective[app.id]?.[agentKind]
          : undefined;
    const modelRow = models?.cards.find((m) => m.id === effective?.card);
    const thinkingLevels = modelRow?.reasoningLevels ?? [];
    // The level the next turn asks for: the conversation's, else the one
    // picked for the new one; else the default: its agent's, else the
    // model's own.
    const own = row ? row.reasoning : held[key]?.reasoning;
    const agentLevel = app.manifest.agent?.model.reasoning;
    const byDefault =
      agentLevel && thinkingLevels.length > 0
        ? reasoningOn(thinkingLevels, agentLevel)
        : (modelRow?.reasoningLevel ?? null);
    const thinking: ChatThinking | undefined =
      thinkingLevels.length > 1
        ? {
            levels: thinkingLevels,
            level: own ? reasoningOn(thinkingLevels, own) : byDefault,
            byDefault,
            picked: own !== undefined,
            pick: (level) => {
              if (session) {
                void client.sessions.patch(session, { reasoning: level }).catch(() => {});
              } else {
                setMemory((m) => ({ ...m, [key]: { ...m[key], reasoning: level ?? undefined } }));
              }
            },
          }
        : undefined;
    const load = modelRow ? loads[modelRow.id] : undefined;
    const waiting =
      modelRow && load !== undefined
        ? (load.waiting ?? loadingWords(modelRow.label, load.load))
        : undefined;
    const pick = (kind: ModelKind, card: string) => {
      if (kind === agentKind && session) {
        void client.sessions.patch(session, { model: card }).catch(() => {});
      } else if (kind === agentKind) {
        setMemory((m) => ({ ...m, [key]: { ...m[key], model: card } }));
      } else {
        pickForApp(app, kind, card);
      }
    };
    if (app.state !== 'enabled' || !models)
      return { kinds: [], pick, download, asked, ...(waiting && { waiting }) };
    return {
      kinds: kindsOf(app).map((kind) =>
        entryOf(app, kind, kind === agentKind ? effective : models.appEffective[app.id]?.[kind]),
      ),
      pick,
      download,
      asked,
      ...(thinking && { thinking }),
      ...(waiting && { waiting }),
    };
  };

  /** The places of the file index the search of an app's agent may keep
   *  to on one of its conversations, the one it keeps to, or the one picked
   *  for the new one under `key`, and the pick; none for a conversation
   *  whose agent does not list file_search, or an index with no place. */
  const placesOf = (app: AppRecord, session: string | null, key: string) => {
    const row = session ? rows.find((s) => s.id === session) : undefined;
    if (places.length === 0 || !searchesFiles(app, row?.agent)) return undefined;
    const chosen = row ? row.place : held[key]?.place;
    const offered: SearchPlaces = {
      places: places.map((place) => ({
        id: place.id,
        name: placeName(place),
        ...(place.path !== undefined && { path: place.path }),
      })),
      current: chosen ?? null,
      pick: (place) => {
        if (session) {
          void client.sessions
            .patch(session, { place })
            .then(() => (place === null ? undefined : givePlace(session, place)))
            .catch(() => {});
        } else {
          setMemory((m) => ({ ...m, [key]: { ...m[key], place: place ?? undefined } }));
        }
      },
    };
    return offered;
  };

  /** The kinds of model an app runs: its agent's first, whose picker sets
   *  the conversation's model, then each kind its manifest names, in its
   *  order. */
  const kindsOf = (app: AppRecord): ModelKind[] => {
    const agentKind = app.manifest.agent?.model.kind;
    return [
      ...new Set<ModelKind>([
        ...(agentKind ? [agentKind] : []),
        ...(Object.keys(app.manifest.models ?? {}) as ModelKind[]),
      ]),
    ];
  };

  /** The picker's entry of one kind of an app: the card `chosen` names, or
   *  why none runs, and the app's candidates. */
  const entryOf = (
    app: AppRecord,
    kind: ModelKind,
    chosen: EffectiveModel | undefined,
  ): ModelPickerKind => {
    const cardOf = (id: string | null | undefined) =>
      id ? (models?.cards.find((c) => c.id === id) ?? null) : null;
    const card = cardOf(chosen?.card);
    return {
      kind,
      current: card
        ? { card }
        : {
            card: null,
            reason: chosen && chosen.card === null ? chosen.reason : 'No provider serves one',
          },
      cards: (models?.appEffective[app.id]?.[kind]?.candidates ?? []).flatMap(
        (id) => cardOf(id) ?? [],
      ),
    };
  };

  /** Sets the app's own model of a kind, as its page in Settings does. */
  const pickForApp = (app: AppRecord, kind: ModelKind, card: string) => {
    void client.models
      .setAppCard(app.id, kind, card)
      .then(() => {
        settingChanged({ setting: 'app_model', value: 'chosen' });
        return refreshModels();
      })
      .catch(() => {});
  };

  /** Downloads a card this computer's Server has not downloaded, or asks a
   *  paired Server for a card it has not. */
  const download = (card: string) => {
    const provider = models?.cards.find((c) => c.id === card)?.provider;
    const paired =
      models !== null && provider !== undefined && pairedServers(models.providers).has(provider);
    void (paired ? ask(card) : client.models.pull(card)).catch(() => {});
  };

  /** The app's own model of a kind, as a view's model slot shows and sets
   *  it; null for an app that is not enabled, before the models are read,
   *  and for a kind the app does not run. */
  const appModelOf = (
    app: AppRecord,
    kind: ModelKind,
  ): { entry: ModelPickerKind; pick(card: string): void } | null => {
    if (app.state !== 'enabled' || !models || !kindsOf(app).includes(kind)) return null;
    return {
      entry: entryOf(app, kind, models.appEffective[app.id]?.[kind]),
      pick: (card) => pickForApp(app, kind, card),
    };
  };

  return { setAppLevel, refusedIn, modelsOf, placesOf, appModelOf, download, asked };
}

export type ComposerState = ReturnType<typeof useComposer>;
