/**
 * What the conversation on screen runs on and at: the model of each kind
 * its app uses, the picker's choices, and the app's permission level with
 * a change the platform refused.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  loadingWords,
  type EffectiveModel,
  type ModelKind,
  type PermissionLevel,
} from '@hearthscale/contract';
import type { ModelPickerKind } from '@hearthscale/ui';
import { client } from '../platform.ts';
import { problemWords } from './words.ts';
import type { MemoryState } from './memory.ts';
import type { PlatformState } from './platform.ts';
import type { SessionsState } from './sessions.tsx';

export function useComposer({
  platform,
  sessions,
  memory,
}: {
  platform: PlatformState;
  sessions: SessionsState;
  memory: MemoryState;
}) {
  const { levels, models, loads, refreshModels } = platform;
  const { selSession, selAppId, selApp, session, showChat } = sessions;
  const { mem, memKey, setMemory } = memory;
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
  const setAppLevel = (app: string, next: PermissionLevel | null) => {
    setLevelRefused(null);
    const session = selSession;
    const from = levels && (levels.apps[app] ?? levels.global);
    void client.levels
      .set(app, next)
      .catch((e: unknown) => setLevelRefused({ app, session, from, words: problemWords(e) }));
  };
  useEffect(() => {
    if (!levels) return;
    setLevelRefused((r) => (r && (levels.apps[r.app] ?? levels.global) !== r.from ? null : r));
  }, [levels]);

  /** A refused level change, shown only in the conversation it was
   *  asked in. */
  const shownRefused = levelRefused?.session === selSession ? levelRefused : null;

  const agentNeed = selApp?.manifest.agent?.model;
  // What the conversation runs on, as the daemon chose it: the session's
  // own answer; for a draft, the card picked for it, else the app's.
  const effective: EffectiveModel | undefined = session
    ? session.effective
    : mem.model
      ? { card: mem.model, source: 'session' }
      : selAppId && agentNeed
        ? models?.appEffective[selAppId]?.[agentNeed.kind]
        : undefined;
  const modelId = effective?.card ?? undefined;
  const modelRow = models?.cards.find((m) => m.id === modelId);
  const load = modelId ? loads[modelId] : undefined;
  const waiting =
    modelRow && load !== undefined
      ? (load.waiting ?? loadingWords(modelRow.label, load.load))
      : undefined;

  // The models the app on screen runs, one entry per kind: its agent's,
  // and each kind its manifest names. The agent's kind reads the session
  // on screen, or the empty chat's own pick; every other kind, and an app
  // with no session on screen, reads the app's own.
  const pickerKinds = useMemo<ModelPickerKind[]>(() => {
    if (!selApp || selApp.state !== 'enabled' || !models) return [];
    const kinds = new Set<ModelKind>(Object.keys(selApp.manifest.models ?? {}) as ModelKind[]);
    const agentKind = selApp.manifest.agent?.model.kind;
    if (agentKind) kinds.add(agentKind);
    const cardOf = (id: string | null | undefined) =>
      id ? (models.cards.find((c) => c.id === id) ?? null) : null;
    return [...kinds].map((kind) => {
      const own = models.appEffective[selApp.id]?.[kind];
      const chosen: EffectiveModel | undefined = kind === agentKind ? effective : own;
      const card = cardOf(chosen?.card);
      return {
        kind,
        current: card
          ? {
              card,
              automatic:
                chosen?.card !== null &&
                (chosen?.source === 'role' || chosen?.source === 'automatic'),
            }
          : {
              card: null,
              reason: chosen && chosen.card === null ? chosen.reason : 'No provider serves one',
            },
        automatic: cardOf(own?.automatic),
        cards: (own?.candidates ?? []).flatMap((id) => cardOf(id) ?? []),
      };
    });
  }, [selApp, models, effective]);
  const pickModel = (kind: ModelKind, card: string | null) => {
    const agentKind = selApp?.manifest.agent?.model.kind;
    if (kind === agentKind && selSession) {
      void client.sessions.patch(selSession, { model: card }).catch(() => {});
    } else if (kind === agentKind && showChat) {
      const key = memKey;
      setMemory((m) => {
        const { model: _drop, ...rest } = m[key] ?? {};
        return { ...m, [key]: card ? { ...rest, model: card } : rest };
      });
    } else if (selAppId) {
      void client.models
        .setAppCard(selAppId, kind, card)
        .then(() => refreshModels())
        .catch(() => {});
    }
  };
  return { setAppLevel, shownRefused, waiting, pickerKinds, pickModel };
}

export type ComposerState = ReturnType<typeof useComposer>;
