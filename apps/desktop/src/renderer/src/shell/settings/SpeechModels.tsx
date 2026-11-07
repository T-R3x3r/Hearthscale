/**
 * An app's speech model among its models: the languages the person speaks, the
 * model in a picker that shows what the data of Hugging Face states of each for
 * those languages and suggests others from a Server's search, and a test of the
 * model in use. The search runs when a menu first opens, waits a moment after a
 * change of language, and runs again when a menu opens after it failed; only the
 * suggested repositories are read, for Hugging Face limits how often a computer may
 * ask.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppRecord,
  HubListing,
  HubRepository,
  ModelCard,
  ModelServer,
} from '@hearthscale/contract';
import {
  Button,
  InfoRow,
  ModelAvatar,
  MultiSelect,
  SettingsNote,
  StatusWord,
  languageName,
  orderLanguages,
  ownLanguages,
  speechWords,
  type ModelSuggestion,
} from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { usePlatformEvent } from '../../events.ts';
import { dictate } from '../dictation.ts';
import { problemWords } from '../words.ts';
import type { RecommendedModel } from '../../../../shared/recommended-model.ts';
import { ModelRow, type ModelRowProps, recommendedBy } from './ModelRows.tsx';

const KIND = 'transcription';
const MOST_SUGGESTED = 3;
/** How long the search waits after a change of language, for the next pick. */
const LANGUAGE_WAIT_MS = 500;
/** What follows a repository's name in the id of a model its Server made of one
 *  file: a dash and the start of the file's digest. */
const FILE_MARK = /^-[0-9a-f]{12}$/;

/** Whether a card holds a file of a repository: its id is the repository's, with
 *  a mark of the file after it where another file of it may be there too. */
function holds(card: ModelCard, repo: string): boolean {
  const id = card.id.slice(card.provider.length + 1).toLowerCase();
  const name = repo.toLowerCase();
  return (
    id === name ||
    (id.startsWith(name) && FILE_MARK.test(id.slice(name.length))) ||
    card.identity?.repository?.toLowerCase() === name
  );
}

/** Tests the model in use on the microphone the setting `input` holds, or else the
 *  computer's own: speak, stop, and see what it heard, with no clean up. */
function Test({
  app,
  input,
  onDone,
}: {
  app: string;
  input: string | undefined;
  onDone: () => void;
}) {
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
    void (input ? client.apps.settings(app) : Promise.resolve(null))
      .then((settings) => {
        const microphone = input && settings?.[input];
        return dictate(app, listener, typeof microphone === 'string' ? microphone : undefined);
      })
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
  }, [app, input, stop]);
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
                  ? 'Transcribing.'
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

export function SpeechRows({
  app,
  row,
  onRead,
}: {
  app: AppRecord;
  row: ModelRowProps;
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
  const [recommended, setRecommended] = useState<RecommendedModel[]>([]);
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
  const cards = row.entry.cards;
  const holders = servers
    .filter((one) => one.id !== serverId && cards.some((card) => card.provider === one.id))
    .map((one) => one.id)
    .join('\n');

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
      const asked = { task: KIND, sort: 'downloads', language: languageKey } as const;
      // A search teaches a Server the facts of its own models, so each one that
      // holds a card hears it too.
      for (const holder of holders ? holders.split('\n') : []) {
        void client.models.discover(holder, asked).catch(() => {});
      }
      void client.models.discover(serverId, asked).then(
        (rows) => {
          if (searched.current !== search) return;
          setFound(rows);
          setSpoken((known) => [
            ...new Set([...known, ...rows.flatMap((one) => one.speech?.languages ?? [])]),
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
  }, [opens, serverId, holders, languageKey, wanted]);

  useEffect(() => {
    let gone = false;
    setRecommended([]);
    if (found) {
      void recommendedBy(app, KIND, languages, found).then(
        (listed) => {
          if (!gone) setRecommended(listed);
        },
        (e: unknown) => {
          if (!gone) setNotice(problemWords(e));
        },
      );
    }
    return () => {
      gone = true;
    };
  }, [found]);

  const hears = (card: ModelCard) => {
    const known = card.speech?.languages ?? [];
    return known.length === 0 || languages.every((code) => known.includes(code));
  };
  const strangers = (found ?? []).filter((one) => !cards.some((card) => holds(card, one.repo)));
  const wordOf = (one: HubRepository | undefined) =>
    recommended.find(({ repo }) => repo === one?.repo)?.word;
  const rank = (one: HubRepository | undefined) => {
    const at = recommended.findIndex(({ repo }) => repo === one?.repo);
    return at < 0 ? recommended.length : at;
  };
  const rowOfCard = (card: ModelCard) => found?.find((one) => holds(card, one.repo));
  const picked = strangers.filter(wordOf);
  const suggested = [...(picked.length > 0 ? picked : strangers)]
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, MOST_SUGGESTED);
  const suggestedKey = suggested.map((one) => one.repo).join('\n');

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

  const take = (repo: string, file: string, place: string) => {
    setNotice(null);
    void client.apps
      .installModel(app.id, { server: place, kind: KIND, repo, file })
      .then(onRead)
      .catch((e: unknown) => setNotice(problemWords(e)));
  };
  const suggestions: ModelSuggestion[] = suggested.flatMap((one) => {
    const listing = listings[one.repo];
    const file = listing?.candidates.find((candidate) => candidate.path === listing.fileToTake);
    if (!file) return [];
    return [
      {
        key: one.repo,
        name: file.name,
        mark: (
          <ModelAvatar identity={one.identity} {...(serverId && { server: serverId })} size={20} />
        ),
        word: wordOf(one),
        sub: speechWords(one.speech, languages),
        places: servers.map(({ id, name, here }) => ({ id, name, here })),
        onTake: (place: string) => take(one.repo, file.path, place),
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
  const current = row.entry.current.card;
  return (
    <>
      <InfoRow
        id="model-languages"
        title="Languages"
        value={
          <MultiSelect
            label="Languages"
            options={orderLanguages(
              [...new Set([...spoken, ...cards.flatMap((card) => card.speech?.languages ?? [])])],
              own,
            )}
            labelOf={languageName}
            picked={languages}
            onPick={setLanguages}
            searchWords="Search languages"
            countWord="languages"
            onOpen={load}
            align="right"
          />
        }
      />
      <ModelRow
        {...row}
        entry={{
          ...row.entry,
          cards: cards.filter(hears).sort((a, b) => rank(rowOfCard(a)) - rank(rowOfCard(b))),
          describe: (card) => speechWords(card.speech ?? null, languages),
          word: (card) => wordOf(rowOfCard(card)),
          suggestions,
          onOpen: load,
        }}
        title="Speech model"
        action={
          current?.state === 'ready' && <Button onClick={() => setTesting(true)}>Test</Button>
        }
        onPick={(picked) => {
          setTesting(false);
          row.onPick(picked);
        }}
        onExplore={(task) =>
          window.hearthscale.showServer({ explore: task, languages, recommended })
        }
      />
      {testing && (
        <div className="hs-setrow">
          <Test
            app={app.id}
            input={app.manifest.models?.[KIND]?.input}
            onDone={() => setTesting(false)}
          />
        </div>
      )}
      {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}
    </>
  );
}
