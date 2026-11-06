/**
 * An app's speech model on its page: the models of Hugging Face and of the
 * library by the languages the person speaks, each with what its data states.
 * The list and every download come from a Server; nothing here names a model.
 * The model in use can be tested, and on this computer takes its hardware and
 * its unload time.
 */
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppRecord,
  HubListing,
  HubRepository,
  ModelCard,
  ModelServer,
  ModelSettingsDocument,
  ModelsAnswer,
  SpeechFacts,
} from '@hearthscale/contract';
import {
  Button,
  DownloadGlyph,
  IconButton,
  InfoRow,
  MicrophoneGlyph,
  Modal,
  SettingsButton,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  SettingsSelect,
  SpeechModelBrowser,
  SpeechModelRow,
  StatusWord,
  TrashGlyph,
  fileToTake,
  languageName,
  orderLanguages,
  speechPicks,
  useFloatingTips,
} from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { PlatformEvents, usePlatformEvent } from '../../events.ts';
import { dictate } from '../dictation.ts';
import { problemWords } from '../words.ts';

const KIND = 'transcription';
const SEARCH_PAUSE_MS = 300;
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

/** The person's own languages, by their short codes. */
const ownLanguages = () => [
  ...new Set(navigator.languages.map((language) => language.toLowerCase().split('-')[0]!)),
];

/** The file a press downloads. */
const fileOf = (listing: HubListing) => fileToTake(listing.candidates);

/** The model's id on its Server, from its card. */
const modelOf = (card: ModelCard) => card.id.slice(card.provider.length + 1);

/** Whether a card holds a file of a repository: its id is the repository's, with
 *  a mark of the file after it where another file of it may be there too. */
function holds(card: ModelCard, repo: string): boolean {
  const id = modelOf(card).toLowerCase();
  const name = repo.toLowerCase();
  return (
    id === name || id.startsWith(`${name}-`) || card.identity?.repository?.toLowerCase() === name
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

export function SpeechModels({
  app,
  models,
  onRead,
}: {
  app: AppRecord;
  models: ModelsAnswer;
  onRead: () => void;
}) {
  const [servers, setServers] = useState<ModelServer[]>([]);
  const [server, setServer] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [languageSearch, setLanguageSearch] = useState('');
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<HubRepository[] | null>(null);
  const [spoken, setSpoken] = useState<string[]>([]);
  const [listings, setListings] = useState<Record<string, HubListing>>({});
  const [pulling, setPulling] = useState<Record<string, number>>({});
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ModelCard | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [notDeleted, setNotDeleted] = useState<string | null>(null);
  const asked = useRef(new Set<string>());
  const tips = useFloatingTips();

  useEffect(() => {
    void client.models.servers().then((named) => {
      setServers(named);
      setServer((held) => held ?? named.find((one) => one.here)?.id ?? named[0]?.id ?? null);
    });
  }, []);

  const own = useMemo(ownLanguages, []);
  const languages = picked ?? own.filter((code) => spoken.includes(code)).slice(0, 1);
  const languageKey = languages.join(',');

  useEffect(() => {
    if (!server) return;
    let gone = false;
    const timer = setTimeout(() => {
      void client.models
        .discover(server, {
          task: KIND,
          sort: 'downloads',
          ...(search.trim() && { search: search.trim() }),
          ...(languageKey && { language: languageKey }),
        })
        .then(
          (rows) => {
            if (gone) return;
            setFound(rows);
            setSpoken((known) => [
              ...new Set([...known, ...rows.flatMap((row) => row.speech?.languages ?? [])]),
            ]);
          },
          (e: unknown) => {
            if (!gone) setNotice(problemWords(e));
          },
        );
    }, SEARCH_PAUSE_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [server, search, languageKey]);

  // The file of each row a press takes, and so its size: a row's listing is read
  // once, for the first rows of each answer.
  useEffect(() => {
    if (!server) return;
    for (const row of found ?? []) {
      if (asked.current.has(row.repo)) continue;
      asked.current.add(row.repo);
      void client.models.repository(server, row.repo).then(
        (listing) => setListings((held) => ({ ...held, [row.repo]: listing })),
        () => {},
      );
    }
  }, [server, found]);

  usePlatformEvent(['provider.changed'], onRead);
  const subscribe = useContext(PlatformEvents);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type !== 'model.residency') return;
        const share =
          event.state === 'downloading' && event.progress?.totalBytes
            ? event.progress.receivedBytes / event.progress.totalBytes
            : null;
        setPulling((held) => {
          const { [event.model]: _ended, ...rest } = held;
          return share === null ? rest : { ...rest, [event.model]: share };
        });
        if (share === null) onRead();
      }),
    [subscribe, onRead],
  );

  const cards = models.cards.filter((card) => card.kind === KIND);
  const inUse = models.appEffective[app.id]?.[KIND]?.card ?? null;
  // Another repository's file of the same weights holds the scores a model's own
  // card may lack. Its speed is its runtime's, so only the errors are taken.
  const factsOf = (repo: string | null, own: SpeechFacts | null): SpeechFacts | null => {
    if (!own || Object.keys(own.errors).length > 0 || !repo) return own;
    const twin = found?.find(
      (row) =>
        row.baseModel?.toLowerCase() === repo.toLowerCase() &&
        Object.keys(row.speech?.errors ?? {}).length > 0,
    );
    return twin ? { ...own, errors: twin.speech!.errors } : own;
  };
  const rows = [
    ...cards
      .map((card) => {
        const hub = found?.find((row) => holds(card, row.repo));
        return {
          key: card.id,
          card,
          repo: null as HubRepository | null,
          facts: factsOf(
            hub?.repo ?? card.identity?.repository ?? null,
            card.speech
              ? { ...card.speech, errors: hub?.speech?.errors ?? card.speech.errors }
              : (hub?.speech ?? null),
          ),
        };
      })
      .filter(
        ({ card, facts }) =>
          languages.length === 0 ||
          card.id === inUse ||
          !facts?.languages.length ||
          languages.every((code) => facts.languages.includes(code)),
      ),
    ...(found ?? [])
      .filter((row) => !cards.some((card) => holds(card, row.repo)))
      .map((row) => ({
        key: row.repo,
        card: null as ModelCard | null,
        repo: row,
        facts: factsOf(row.repo, row.speech),
      })),
  ];
  const picks = speechPicks(rows, languages, MAC);
  const rank = (row: (typeof rows)[number]) =>
    row.card?.id === inUse ? 0 : row.card?.state === 'ready' ? 1 : picks.has(row.key) ? 2 : 3;
  const ordered = [...rows].sort((a, b) => rank(a) - rank(b));
  const offered = orderLanguages(
    [...new Set([...spoken, ...cards.flatMap((card) => card.speech?.languages ?? [])])],
    own,
  );

  const use = (card: string) => {
    setNotice(null);
    setTesting(false);
    void client.models
      .setAppCard(app.id, KIND, card)
      .then(onRead)
      .catch((e: unknown) => setNotice(problemWords(e)));
  };
  const download = (row: HubRepository) => {
    const listing = listings[row.repo];
    const file = listing && fileOf(listing);
    if (!file || !server) return;
    setNotice(null);
    void client.apps
      .installModel(app.id, { server, kind: KIND, repo: row.repo, file: file.path })
      .then(onRead)
      .catch((e: unknown) => setNotice(problemWords(e)));
  };
  const remove = (card: ModelCard) => {
    setDeleting(true);
    setNotDeleted(null);
    void client.models
      .removeDevice(modelOf(card))
      .then(() => {
        setRemoving(null);
        onRead();
      })
      .catch((e: unknown) => setNotDeleted(problemWords(e)))
      .finally(() => setDeleting(false));
  };
  const onThisComputer = (card: ModelCard) => card.location === 'local';

  const actionsOf = (row: (typeof rows)[number]) => {
    const { card, repo } = row;
    if (card) {
      const share = pulling[modelOf(card)] ?? pulling[card.id];
      if (card.state === 'downloading' || share !== undefined) {
        return (
          <>
            <StatusWord tone="info" live>
              {share === undefined ? 'Downloading' : `${Math.round(share * 100)}%`}
            </StatusWord>
            {onThisComputer(card) && (
              <Button onClick={() => void client.models.cancelPull(modelOf(card))}>Cancel</Button>
            )}
          </>
        );
      }
      if (card.state === 'absent') {
        return (
          <Button
            icon={<DownloadGlyph size={13} />}
            onClick={() =>
              void client.models.pull(card.id).catch((e: unknown) => setNotice(problemWords(e)))
            }
          >
            Download
          </Button>
        );
      }
      if (card.id === inUse) {
        return (
          <>
            <Button icon={<MicrophoneGlyph size={13} />} onClick={() => setTesting(true)}>
              Test
            </Button>
            <StatusWord tone="ok">Selected</StatusWord>
          </>
        );
      }
      const deleteTip = tips(`delete-${card.id}`, 'Delete');
      return (
        <>
          <Button onClick={() => use(card.id)}>Use</Button>
          {onThisComputer(card) && (
            <>
              <IconButton
                aria-label={`Delete ${card.label}`}
                {...deleteTip.hover}
                onClick={() => {
                  setNotDeleted(null);
                  setRemoving(card);
                }}
              >
                <TrashGlyph size={13} />
              </IconButton>
              {deleteTip.tip}
            </>
          )}
        </>
      );
    }
    const listing = repo && listings[repo.repo];
    const why = !listing
      ? 'Reading the files of this model.'
      : fileOf(listing)
        ? undefined
        : 'This model publishes no file that can be checked.';
    const downloadTip = tips(`download-${row.key}`, why);
    return (
      <span className="hs-tipwrap" {...downloadTip.hover}>
        <Button
          icon={<DownloadGlyph size={13} />}
          disabled={why !== undefined}
          onClick={() => repo && download(repo)}
        >
          Download
        </Button>
        {downloadTip.tip}
      </span>
    );
  };

  const selected = cards.find((card) => card.id === inUse);
  return (
    <>
      <SettingsSection>Speech model</SettingsSection>
      <SettingsCard>
        <SpeechModelBrowser
          languages={offered}
          picked={languages}
          onPick={setPicked}
          languageSearch={languageSearch}
          onLanguageSearch={setLanguageSearch}
          heading={
            languages.length > 0
              ? `Models for ${languages.map(languageName).join(' and ')}`
              : 'All models'
          }
          search={search}
          onSearch={setSearch}
          headingEnd={
            servers.length > 1 && server ? (
              <SettingsSelect
                label="Server"
                value={server}
                options={servers.map((one) => ({ value: one.id, label: one.name }))}
                onPick={setServer}
                minWidth={120}
              />
            ) : undefined
          }
        >
          {ordered.map((row) => {
            const size =
              row.card?.sizeBytes ??
              (row.repo && listings[row.repo.repo]
                ? fileOf(listings[row.repo.repo]!)?.sizeBytes
                : undefined);
            return (
              <SpeechModelRow
                key={row.key}
                name={
                  row.card?.label ??
                  (row.repo && listings[row.repo.repo]
                    ? fileOf(listings[row.repo.repo]!)?.name
                    : undefined) ??
                  (row.repo?.repo.split('/').pop() ?? row.key).replace(/-gguf$/i, '')
                }
                {...(row.card?.identity
                  ? { identity: row.card.identity, server: row.card.provider }
                  : row.repo && { identity: row.repo.identity, ...(server && { server }) })}
                summary={row.repo?.repo ?? row.card?.identity?.repository ?? row.key}
                facts={row.facts}
                languages={languages}
                {...(size !== undefined && { sizeBytes: size })}
                picks={picks.get(row.key) ?? []}
                mac={MAC}
                actions={actionsOf(row)}
              >
                {testing && row.card?.id === inUse && (
                  <Test app={app.id} onDone={() => setTesting(false)} />
                )}
              </SpeechModelRow>
            );
          })}
          {found && ordered.length === 0 && (
            <p className="hs-speech-empty">No model on Hugging Face matches.</p>
          )}
        </SpeechModelBrowser>
        {selected && onThisComputer(selected) && <ModelHardware model={modelOf(selected)} />}
      </SettingsCard>
      {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}
      {removing && (
        <Modal
          title={`Delete ${removing.label}?`}
          onClose={() => {
            if (!deleting) setRemoving(null);
          }}
        >
          <p className="hs-settings-note">
            This removes the downloaded files from this computer. You can download the model again
            from this list.
          </p>
          {notDeleted && (
            <p className="hs-settings-note hs-model-error" role="alert">
              {notDeleted}
            </p>
          )}
          <div className="hs-model-settings-footer">
            <SettingsButton disabled={deleting} onClick={() => setRemoving(null)}>
              Cancel
            </SettingsButton>
            <SettingsButton disabled={deleting} onClick={() => remove(removing)}>
              {deleting ? 'Deleting…' : 'Delete model'}
            </SettingsButton>
          </div>
        </Modal>
      )}
    </>
  );
}
