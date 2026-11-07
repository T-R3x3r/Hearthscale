/**
 * An app's speech model among its models: the languages the person speaks, the
 * model in a picker that shows what the data of Hugging Face states of each for
 * those languages and suggests others from a Server's search, a test of the model
 * in use, and on this computer its hardware and its unload time. Nothing here names
 * a model. The search runs when a menu first opens, waits a moment after a change of
 * language, and runs again when a menu opens after it failed; only the suggested
 * repositories are read, for Hugging Face limits how often a computer may ask.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppRecord,
  HubListing,
  HubRepository,
  ModelCard,
  ModelServer,
  ModelSettingsDocument,
  ModelsAnswer,
  PairedInstall,
  SpeechFacts,
} from '@hearthscale/contract';
import {
  Button,
  InfoRow,
  LanguagePicker,
  ModelAvatar,
  ModelPicker,
  SettingControls,
  SettingsNote,
  SettingsSelect,
  StatusWord,
  fileToTake,
  orderLanguages,
  pickWord,
  speechPicks,
  speechWords,
  type ModelPickerKind,
  type ModelSuggestion,
} from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { usePlatformEvent } from '../../events.ts';
import { dictate } from '../dictation.ts';
import { pairedServers } from '../pairedAsks.ts';
import { problemWords } from '../words.ts';

const KIND = 'transcription';
const MAC = navigator.platform.startsWith('Mac');
const UNLOAD: { value: string; label: string }[] = [
  { value: 'server', label: 'As the Server does' },
  { value: 'never', label: 'Never' },
  { value: '0', label: 'At once' },
  { value: '120', label: 'After 2 minutes' },
  { value: '300', label: 'After 5 minutes' },
  { value: '600', label: 'After 10 minutes' },
  { value: '900', label: 'After 15 minutes' },
  { value: '3600', label: 'After 1 hour' },
];
/** Longer than a computer stays on. */
const NEVER_SECONDS = 10 * 365 * 24 * 3600;
/** The most models the menu suggests. */
const MOST_SUGGESTED = 3;
const MENU_WIDTH = 440;
/** How long the search waits after a change of language, for the next pick. */
const LANGUAGE_WAIT_MS = 500;
/** What follows a repository's name in the id of a model its Server made of one
 *  file: a dash and the start of the file's digest. */
const FILE_MARK = /^-[0-9a-f]{12}$/;

/** The languages of this computer, as short codes. */
const ownLanguages = () => [
  ...new Set(navigator.languages.map((language) => language.toLowerCase().split('-')[0]!)),
];

/** The model's id on its Server, from its card. */
const modelOf = (card: ModelCard) => card.id.slice(card.provider.length + 1);

/** Whether a card holds a file of a repository: its id is the repository's, with
 *  a mark of the file after it where another file of it may be there too. */
function holds(card: ModelCard, repo: string): boolean {
  const id = modelOf(card).toLowerCase();
  const name = repo.toLowerCase();
  return (
    id === name ||
    (id.startsWith(name) && FILE_MARK.test(id.slice(name.length))) ||
    card.identity?.repository?.toLowerCase() === name
  );
}

/** Tests the model in use on the microphone the app's setting of that name holds:
 *  speak, stop, and see what it heard, with no clean up. */
function Test({ app, onDone }: { app: string; onDone: () => void }) {
  const [words, setWords] = useState('');
  const [phase, setPhase] = useState<'opening' | 'hearing' | 'working' | 'done'>('opening');
  const [problem, setProblem] = useState<string | null>(null);
  const [took, setTook] = useState<{ wait: number; speech: number } | null>(null);
  const hearing = useRef<Awaited<ReturnType<typeof dictate>> | null>(null);
  const startedAt = useRef(0);
  const stop = useCallback(async () => {
    const running = hearing.current;
    if (!running) return;
    hearing.current = null;
    const stopped = performance.now();
    setPhase('working');
    try {
      const said = await running.stop();
      setWords(said);
      if (said) {
        setTook({
          wait: (performance.now() - stopped) / 1000,
          speech: (stopped - startedAt.current) / 1000,
        });
      }
    } catch (e) {
      setProblem(problemWords(e));
    }
    setPhase('done');
  }, []);
  useEffect(() => {
    let gone = false;
    const listener = {
      heard: (said: string) => {
        if (!gone) setWords(said);
      },
      ended: () => void stop(),
    };
    void client.apps
      .settings(app)
      .then(({ microphone }) =>
        dictate(app, listener, typeof microphone === 'string' ? microphone : undefined),
      )
      .then(
        (running) => {
          if (gone) {
            running.cancel();
            return;
          }
          hearing.current = running;
          startedAt.current = performance.now();
          setPhase('hearing');
        },
        (e: unknown) => {
          if (!gone) {
            setProblem(problemWords(e));
            setPhase('done');
          }
        },
      );
    return () => {
      gone = true;
      hearing.current?.cancel();
      hearing.current = null;
    };
  }, [app, stop]);
  return (
    <div className="hs-speech-test" role="status">
      <p>
        {problem ??
          (words ||
            (phase === 'done'
              ? 'No speech was heard.'
              : phase === 'opening'
                ? 'Opening the microphone.'
                : phase === 'working'
                  ? 'The model is writing.'
                  : 'Speak now.'))}
      </p>
      <span className="hs-speech-test-end">
        {took && (
          <StatusWord tone="info">
            {took.wait.toFixed(1)} s for {took.speech.toFixed(0)} s of speech
          </StatusWord>
        )}
        {phase === 'hearing' ? (
          <Button variant="primary" onClick={() => void stop()}>
            Stop
          </Button>
        ) : (
          <Button onClick={onDone}>{phase === 'done' ? 'Close' : 'Cancel'}</Button>
        )}
      </span>
    </div>
  );
}

/** Where the model in use runs and how long it stays loaded, on this computer. */
function ModelHardware({ model }: { model: string }) {
  const [document, setDocument] = useState<ModelSettingsDocument | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    void client.models.deviceSettings(model).then(setDocument, () => setDocument(null));
  }, [model]);
  if (!document || document.unavailableSettings['audio.hardware']) return null;
  const change = (audio: { hardware?: string; unloadSeconds?: number }) => {
    const { hardware: _hardware, unloadSeconds: _unload, ...rest } = document.overrides.audio ?? {};
    const hardware = 'hardware' in audio ? audio.hardware : document.overrides.audio?.hardware;
    const unload =
      'unloadSeconds' in audio ? audio.unloadSeconds : document.overrides.audio?.unloadSeconds;
    setNotice(null);
    void client.models
      .setDeviceSettings(model, {
        ...document.overrides,
        audio: {
          ...rest,
          ...(hardware !== undefined && { hardware }),
          ...(unload !== undefined && { unloadSeconds: unload }),
        },
      })
      .then(setDocument, (e: unknown) => setNotice(problemWords(e)));
  };
  const seconds = document.overrides.audio?.unloadSeconds;
  return (
    <>
      <InfoRow
        id="speech-hardware"
        title="Hardware"
        help="Automatic uses the graphics card. If that fails, the same recording runs on the processor."
        value={
          <SettingsSelect
            label="Hardware"
            value={document.overrides.audio?.hardware ?? 'automatic'}
            options={[
              { value: 'automatic', label: 'Automatic' },
              { value: 'cpu', label: 'Processor' },
              ...document.hardware.map((device) => ({ value: device.id, label: device.name })),
            ]}
            onPick={(value) =>
              change(value === 'automatic' ? { hardware: undefined } : { hardware: value })
            }
          />
        }
      />
      <InfoRow
        id="speech-unload"
        title="Unload the model"
        value={
          <SettingsSelect
            label="Unload the model"
            value={
              seconds === undefined
                ? 'server'
                : seconds >= NEVER_SECONDS
                  ? 'never'
                  : String(seconds)
            }
            options={UNLOAD}
            onPick={(value) =>
              change({
                unloadSeconds:
                  value === 'server'
                    ? undefined
                    : value === 'never'
                      ? NEVER_SECONDS
                      : Number(value),
              })
            }
          />
        }
      />
      {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}
    </>
  );
}

/** The rows of an app's speech model in its Models card: its languages, its
 *  model with a test, and where that model runs. */
export function SpeechRows({
  app,
  models,
  entry,
  sub,
  downloads,
  asked,
  waiting,
  onPick,
  onDefault,
  onDownload,
  onRead,
}: {
  app: AppRecord;
  models: ModelsAnswer;
  /** The picker's kind, as for any model. */
  entry: ModelPickerKind;
  /** Why no model can run, where none can. */
  sub?: string | undefined;
  downloads: Record<string, number>;
  asked: string[];
  /** The installs of this app that wait for the person on another computer. */
  waiting: PairedInstall[];
  onPick: (card: string) => void;
  onDefault?: (() => void) | undefined;
  onDownload: (card: string) => void;
  onRead: () => void;
}) {
  const own = useMemo(ownLanguages, []);
  const [stored, setStored] = useState<string[]>([]);
  /** Each press that opened a menu: the first starts the search, and a later one
   *  runs again what failed. */
  const [opens, setOpens] = useState(0);
  const wanted = opens > 0;
  /** The Server and the languages of the search that runs or answered; null
   *  before the first and after one that failed. */
  const searched = useRef<string | null>(null);
  const [known, setKnown] = useState<ModelServer[]>([]);
  const [found, setFound] = useState<HubRepository[] | null>(null);
  const [spoken, setSpoken] = useState<string[]>([]);
  const [listings, setListings] = useState<Record<string, HubListing>>({});
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const read = useRef(new Set<string>());

  useEffect(() => {
    void client.models.appLanguages(app.id).then(
      ({ languages }) => setStored(languages),
      () => {},
    );
  }, [app.id]);

  const languages = stored.length > 0 ? stored : own.slice(0, 1);
  const languageKey = languages.join(',');
  const servers = known.filter((one) => one.status === 'ready');
  const server = servers.find((one) => one.here) ?? servers[0];
  const serverId = server?.id ?? null;

  const readServers = useCallback(() => {
    if (wanted) void client.models.servers().then(setKnown, () => {});
  }, [wanted]);
  useEffect(readServers, [readServers]);
  usePlatformEvent(['provider.changed'], readServers);

  useEffect(() => {
    if (!wanted || !serverId) return;
    const search = `${serverId}\n${languageKey}`;
    if (searched.current === search) return;
    const wait = searched.current === null ? 0 : LANGUAGE_WAIT_MS;
    const timer = setTimeout(() => {
      searched.current = search;
      setNotice(null);
      void client.models
        .discover(serverId, { task: KIND, sort: 'downloads', language: languageKey })
        .then(
          (rows) => {
            if (searched.current !== search) return;
            setFound(rows);
            setSpoken((known) => [
              ...new Set([...known, ...rows.flatMap((row) => row.speech?.languages ?? [])]),
            ]);
          },
          (e: unknown) => {
            if (searched.current !== search) return;
            searched.current = null;
            setNotice(problemWords(e));
          },
        );
    }, wait);
    return () => clearTimeout(timer);
  }, [opens, serverId, languageKey, wanted]);

  const cards = entry.cards;
  /** Another repository's file of the same weights holds the scores a model's own
   *  card may lack. Its speed is its runtime's, so only the errors are taken. */
  const factsOf = (card: ModelCard): SpeechFacts | null => {
    const hub = found?.find((row) => holds(card, row.repo));
    const stated = card.speech
      ? { ...card.speech, errors: hub?.speech?.errors ?? card.speech.errors }
      : (hub?.speech ?? null);
    const repo = hub?.repo ?? card.identity?.repository;
    if (!stated || Object.keys(stated.errors).length > 0 || !repo) return stated;
    const twin = found?.find(
      (row) =>
        row.baseModel?.toLowerCase() === repo.toLowerCase() &&
        Object.keys(row.speech?.errors ?? {}).length > 0,
    );
    return twin ? { ...stated, errors: twin.speech!.errors } : stated;
  };
  const hears = (card: ModelCard) => {
    const known = factsOf(card)?.languages ?? [];
    return known.length === 0 || languages.every((code) => known.includes(code));
  };
  const strangers = (found ?? []).filter((row) => !cards.some((card) => holds(card, row.repo)));
  const picks = speechPicks(
    [
      ...cards.map((card) => ({ key: card.id, facts: factsOf(card) })),
      ...strangers.map((row) => ({ key: row.repo, facts: row.speech })),
    ],
    languages,
    MAC,
  );
  const wordOf = (key: string) => pickWord(picks.get(key) ?? []);
  const rank = (key: string) => {
    const word = wordOf(key);
    return word === 'Recommended' ? 0 : word ? 1 : 2;
  };
  const picked = strangers.filter((row) => wordOf(row.repo));
  const suggested = [...(picked.length > 0 ? picked : strangers)]
    .sort((a, b) => rank(a.repo) - rank(b.repo))
    .slice(0, MOST_SUGGESTED);
  const suggestedKey = suggested.map((row) => row.repo).join('\n');

  useEffect(() => {
    if (!serverId) return;
    for (const repo of suggestedKey ? suggestedKey.split('\n') : []) {
      if (read.current.has(repo)) continue;
      read.current.add(repo);
      void client.models.repository(serverId, repo).then(
        (listing) => setListings((held) => ({ ...held, [repo]: listing })),
        () => read.current.delete(repo),
      );
    }
  }, [serverId, suggestedKey, opens]);

  const take = (row: HubRepository, file: string, place: string) => {
    setNotice(null);
    void client.apps
      .installModel(app.id, { server: place, kind: KIND, repo: row.repo, file })
      .then(onRead)
      .catch((e: unknown) => setNotice(problemWords(e)));
  };
  const suggestions: ModelSuggestion[] = suggested.flatMap((row) => {
    const listing = listings[row.repo];
    const file = listing && fileToTake(listing.candidates);
    if (!file) return [];
    return [
      {
        key: row.repo,
        name: file.name,
        mark: (
          <ModelAvatar identity={row.identity} {...(serverId && { server: serverId })} size={20} />
        ),
        word: wordOf(row.repo),
        sub: speechWords(row.speech, languages, MAC),
        places: servers.map(({ id, name, here }) => ({ id, name, here })),
        onTake: (place: string) => take(row, file.path, place),
      },
    ];
  });

  const setLanguages = (picked: string[]) => {
    setStored(picked);
    void client.models
      .setAppLanguages(app.id, picked)
      .catch((e: unknown) => setNotice(problemWords(e)));
  };
  const load = useCallback(() => setOpens((count) => count + 1), []);
  const current = entry.current.card;
  const paired = pairedServers(models.providers);
  const shown: ModelPickerKind = {
    ...entry,
    cards: cards.filter(hears).sort((a, b) => rank(a.id) - rank(b.id)),
    describe: (card) => speechWords(factsOf(card), languages, MAC),
    word: (card) => wordOf(card.id),
    search: true,
    suggestions,
    menuWidth: MENU_WIDTH,
    onOpen: load,
  };
  return (
    <>
      <InfoRow
        id="model-languages"
        title="Languages"
        value={
          <LanguagePicker
            languages={orderLanguages(
              [...new Set([...spoken, ...cards.flatMap((card) => card.speech?.languages ?? [])])],
              own,
            )}
            picked={languages}
            onPick={setLanguages}
            onOpen={load}
            align="right"
          />
        }
      />
      <InfoRow
        id={`model-${KIND}`}
        title="Speech model"
        {...(sub && { sub })}
        value={
          <SettingControls>
            {current?.state === 'ready' && <Button onClick={() => setTesting(true)}>Test</Button>}
            <ModelPicker
              kinds={[shown]}
              providers={models.providers}
              downloads={downloads}
              asked={asked}
              onPick={(_kind, picked) => {
                setTesting(false);
                onPick(picked);
              }}
              {...(onDefault && { onDefault })}
              onDownload={onDownload}
              onExplore={(task) => window.hearthscale.showServer({ explore: task, languages })}
            />
          </SettingControls>
        }
      />
      {testing && (
        <div className="hs-setrow">
          <Test app={app.id} onDone={() => setTesting(false)} />
        </div>
      )}
      {waiting.map((plan) => (
        <SettingsNote key={plan.card}>
          Waiting for {paired.get(plan.server) ?? plan.server} to approve {plan.label}.
        </SettingsNote>
      ))}
      {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}
    </>
  );
}

/** The hardware rows of the app's speech model, where it runs on this computer. */
export function SpeechHardware({ card }: { card: ModelCard | null }) {
  if (card?.location !== 'local') return null;
  const model = modelOf(card);
  return <ModelHardware key={model} model={model} />;
}
