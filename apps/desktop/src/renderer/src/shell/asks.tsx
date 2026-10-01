/**
 * The requests the platform raises, placed where the person meets them:
 * docked on the composer of the conversation they belong to, docked where
 * an own app's page placed its composer, or floating over the inner
 * window; and the catalogue entries an agent proposed, docked beside them.
 */
import { useMemo, useRef, useState } from 'react';
import type { Ask, AskAnswer } from '@hearthscale/contract';
import { ClientError } from '@hearthscale/client';
import { AskPanel, serviceOf, SuggestionDrawer } from '@hearthscale/ui';
import { client } from '../platform.ts';
import type { ModesState } from './modes.ts';
import { dropFrom, dropKey, type PlatformState } from './platform.ts';
import type { SessionsState } from './sessions.tsx';
import { appPage } from './settings/corePages.tsx';
import { browserSignIn } from './sign-in.ts';
import { problemWords } from './words.ts';

/** The press guard's clock: when each request was first drawn, where. */
const shownAt = new Map<string, number>();
const firstShown = (ask: string, placement: string) => {
  const key = `${ask}:${placement}`;
  if (!shownAt.has(key)) shownAt.set(key, Date.now());
  return shownAt.get(key)!;
};

export function useAsks({
  platform,
  sessions,
  modes,
}: {
  platform: PlatformState;
  sessions: SessionsState;
  modes: ModesState;
}) {
  const {
    apps,
    setApps,
    asks,
    setAsks,
    refreshAsks,
    suggestions,
    installing,
    setInstalling,
    suggestionNote,
    setSuggestionNote,
    dropSuggestion,
  } = platform;
  const { selSession, selAppId, showChat, showOwn, children, openApp } = sessions;
  const { inMode, openSettings } = modes;
  /** The app sign-ins whose browser half this window runs. */
  const signingIn = useRef(new Set<string>());
  /** The own apps whose page placed its composer for requests to dock on. */
  const [anchored, setAnchored] = useState<Set<string>>(() => new Set());

  /** Accepting a proposal installs the entry; an installed app opens on
   *  its enable card, a plugin on its settings page. */
  const acceptSuggestion = async (entry: string) => {
    setInstalling((set) => new Set(set).add(entry));
    setSuggestionNote((m) => dropKey(m, entry));
    try {
      await client.market.install(entry, [], false);
      const list = await client.apps.list();
      setApps(list);
      const installed = list.find((a) => a.id === entry);
      if (installed?.manifest.contributes?.main) openApp(entry);
      else if (installed) openSettings(appPage(entry));
      dropSuggestion(entry);
    } catch (e) {
      setSuggestionNote((m) => ({ ...m, [entry]: problemWords(e) }));
    }
    setInstalling((set) => dropFrom(set, entry));
  };

  // A request docks on the composer of the conversation on screen that it
  // belongs to, directly or through a helper; on an own app's page, it
  // docks where the page placed its composer; every other one floats over
  // the inner window.
  const shownHere = (ask: Ask) =>
    inMode &&
    selSession !== null &&
    (ask.session === selSession || ask.authoritySession === selSession);
  const dockedAsks = showChat ? asks.filter(shownHere) : [];
  const anchoredAsks = showOwn && selAppId && anchored.has(selAppId) ? asks.filter(shownHere) : [];
  const floatingAsks = asks.filter((a) => !dockedAsks.includes(a) && !anchoredAsks.includes(a));
  const needsYou = useMemo(
    () => new Set(asks.flatMap((a) => [a.session, a.authoritySession].filter(Boolean) as string[])),
    [asks],
  );
  const answerAsk = (ask: Ask, answer: AskAnswer) => {
    setAsks((open) => open.filter((a) => a.id !== ask.id));
    // Sign in on an app's sign-in card is this window's to run: its start
    // answers the card, then the browser opens. A second press on the same
    // card starts nothing.
    const login = ask.kind === 'app.login' && answer.allow ? ask.facts.login : undefined;
    if (login) {
      if (signingIn.current.has(login)) return;
      signingIn.current.add(login);
      void browserSignIn(async (redirectUri) => ({
        address: await client.apps.startLogin(login, redirectUri),
        finish: (callback) => client.apps.finishLogin(login, callback),
      }))
        .catch((e: unknown) => {
          void refreshAsks();
          window.hearthscale.notify({
            title: `Sign in to ${serviceOf(ask.facts.authorizationEndpoint)}`,
            body: problemWords(e),
          });
        })
        .finally(() => signingIn.current.delete(login));
      return;
    }
    // An answer to a request that is closed only drops it; any other
    // refusal leaves it open, and the notice gives the reason.
    void client.asks.answer(ask.id, answer).catch((e: unknown) => {
      void refreshAsks();
      if (e instanceof ClientError && e.code === 'not-found') return;
      window.hearthscale.notify({ title: 'Your answer was not saved', body: problemWords(e) });
    });
  };
  /** The words that answer the first of these requests, when it is the
   *  agent's question. */
  const wordsFor = (list: Ask[]) => {
    const ask = list[0];
    return ask?.kind === 'question'
      ? (text: string) => answerAsk(ask, { allow: true, text })
      : undefined;
  };
  const chatWords = wordsFor(dockedAsks);
  const pickFor = (shape: 'folder' | 'file') =>
    shape === 'folder' ? window.hearthscale.pickFolder() : window.hearthscale.pickFile();
  /** The panel of the first of several requests; a docked one counts
   *  presses from when it appeared or its place last moved. */
  const askPanel = (list: Ask[], placement: 'docked' | 'floating', movedAt = 0) => {
    const ask = list[0];
    if (!ask) return null;
    const owner = ask.principal.kind === 'app' ? ask.principal.id : 'Hearthscale';
    const name = apps.find((a) => a.id === owner)?.manifest.name ?? owner;
    const helper =
      ask.session && ask.session !== ask.authoritySession
        ? children.find((s) => s.id === ask.session)?.title
        : undefined;
    return (
      <AskPanel
        key={ask.id}
        ask={ask}
        appName={name}
        {...(helper && { helper })}
        count={list.length}
        placement={placement}
        since={Math.max(firstShown(ask.id, placement), movedAt)}
        keys={placement === 'floating' || floatingAsks.length === 0}
        onAnswer={(answer) => answerAsk(ask, answer)}
        onPick={pickFor}
      />
    );
  };
  const held = selSession ? (suggestions[selSession] ?? []) : [];
  const chatDock =
    dockedAsks.length > 0 || held.length > 0 ? (
      <>
        {askPanel(dockedAsks, 'docked')}
        {held.map((s) => (
          <SuggestionDrawer
            key={s.entry}
            name={s.name}
            busy={installing.has(s.entry)}
            {...(suggestionNote[s.entry] !== undefined && { note: suggestionNote[s.entry] })}
            onInstall={() => void acceptSuggestion(s.entry)}
            onDismiss={() => dropSuggestion(s.entry)}
          />
        ))}
      </>
    ) : undefined;
  return {
    setAnchored,
    dockedAsks,
    anchoredAsks,
    floatingAsks,
    needsYou,
    askPanel,
    wordsFor,
    chatWords,
    chatDock,
  };
}

export type AsksState = ReturnType<typeof useAsks>;
