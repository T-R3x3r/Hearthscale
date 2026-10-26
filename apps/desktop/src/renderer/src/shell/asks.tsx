/**
 * The requests the platform raises, placed where the person meets them:
 * docked on the composer of every tile in front that shows the
 * conversation they belong to; else docked where the page of the app
 * they belong to placed its composer or its cards; else floating over
 * the tile of that app, which alone dims; else floating over the
 * workspace. Beside them dock the catalogue entries an agent proposed.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { extensionsFor, type Ask, type AskAnswer } from '@hearthscale/contract';
import { ClientError } from '@hearthscale/client';
import {
  AskPanel,
  ownResource,
  serviceOf,
  SuggestionDrawer,
  ViewFrame,
  type FormResource,
  type OwnResources,
} from '@hearthscale/ui';
import { client } from '../platform.ts';
import type { ModalsState } from './modals.tsx';
import type { PagesState } from './pages.ts';
import type { PanelsState } from './panels.tsx';
import { dropFrom, dropKey, onRail, railSurface, type PlatformState } from './platform.ts';
import type { SessionsState } from './sessions.tsx';
import { appPage } from './settings/corePages.tsx';
import { browserSignIn } from './sign-in.ts';
import { approvalAnswered, record } from './telemetry.ts';
import { problemWords } from './words.ts';
import { shownTiles } from './workspace/model.ts';
import type { WorkspaceHook } from './workspace/useWorkspace.ts';

/** The hosts of a request no app's manifest names: none, one list for
 *  every draw so a form is not read again. */
const NO_HOSTS: string[] = [];

/** The press guard's clock: when each request was first drawn, where. */
const shownAt = new Map<string, number>();
const firstShown = (ask: string, place: string) => {
  const key = `${ask}:${place}`;
  if (!shownAt.has(key)) shownAt.set(key, Date.now());
  return shownAt.get(key)!;
};

/** What a page in a tab shows of its app's conversations and requests:
 *  the conversations of its chat and composer slots, and whether it
 *  placed a composer or cards for the app's other requests. */
export interface PageDocks {
  app: string;
  sessions: string[];
  docks: boolean;
}

/** What a chat docks on its composer: the panel of the first request, the
 *  agent's proposals, whether a request rests the editor, and the words
 *  that answer a question. */
export interface ChatDock {
  dock?: ReactNode;
  answering: boolean;
  answerText?: (text: string) => void;
}

export function useAsks({
  platform,
  sessions,
  pages: { openSettings },
  workspace,
  modals,
  panels,
}: {
  platform: PlatformState;
  sessions: SessionsState;
  pages: PagesState;
  workspace: WorkspaceHook;
  modals: ModalsState;
  panels: PanelsState;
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
    sessions: rows,
    levels,
  } = platform;
  const { children, openApp } = sessions;
  /** The app sign-ins whose browser half this window runs. */
  const signingIn = useRef(new Set<string>());
  /** The offline switch, which takes the network away from forms'
   *  pictures as from views. */
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    void window.hearthscale.views.offline().then(setOffline);
    return window.hearthscale.views.onOffline(setOffline);
  }, []);
  /** What each page in a tab shows, by its tab. */
  const [pages, setPages] = useState<Record<string, PageDocks>>({});
  const reportPage = (tab: string, docks: PageDocks | null) =>
    setPages((held) => {
      const before = held[tab];
      if (docks === null) return before ? dropKey(held, tab) : held;
      return before && JSON.stringify(before) === JSON.stringify(docks)
        ? held
        : { ...held, [tab]: docks };
    });
  // The press guard's clock of a request that is answered goes with it.
  useEffect(() => {
    for (const key of shownAt.keys()) {
      if (!asks.some((ask) => key.startsWith(`${ask.id}:`))) shownAt.delete(key);
    }
  }, [asks]);

  /** Accepting a proposal installs the entry; an installed app the rail
   *  shows opens on its surface, any other on its settings page. */
  const acceptSuggestion = async (entry: string) => {
    setInstalling((set) => new Set(set).add(entry));
    setSuggestionNote((m) => dropKey(m, entry));
    try {
      await client.market.install(entry, [], false);
      const list = await client.apps.list();
      setApps(list);
      const installed = list.find((a) => a.id === entry);
      if (installed && onRail(installed)) openApp(entry);
      else if (installed) openSettings(appPage(entry));
      dropSuggestion(entry);
    } catch (e) {
      setSuggestionNote((m) => ({ ...m, [entry]: problemWords(e) }));
    }
    setInstalling((set) => dropFrom(set, entry));
  };

  // What the tiles show in front: the conversations of chats and slots,
  // the pages that dock their app's requests, and each app's tab, the one
  // in the focused tile first. A tab a modal covers docks nothing, so its
  // requests float over its tile, above the modal.
  const { state } = workspace;
  const tiles = shownTiles(state);
  const ordered = [
    ...tiles.filter((t) => t.id === state.focus),
    ...tiles.filter((t) => t.id !== state.focus),
  ];
  const keyedTab = tiles.find((t) => t.id === state.focus)?.active ?? null;
  const shownSessions = new Set<string>();
  const pageOf = new Map<string, string>();
  const tabOfApp = new Map<string, string>();
  for (const tile of ordered) {
    const tab = state.tabs[tile.active];
    if (!tab) continue;
    const page = pages[tab.id];
    const app = page?.app ?? (tab.kind === 'app' ? tab.app : null);
    if (app && !tabOfApp.has(app)) tabOfApp.set(app, tab.id);
    if (modals.of(tab.id)) continue;
    if (page) {
      for (const s of page.sessions) shownSessions.add(s);
      if (page.docks && !pageOf.has(page.app)) pageOf.set(page.app, tab.id);
    } else if (tab.kind === 'app' && tab.session) {
      const record = apps.find((a) => a.id === tab.app);
      if (record?.manifest.agent && !railSurface(record)) shownSessions.add(tab.session);
    }
  }
  /** The app a request belongs to: its conversation's, else the app that
   *  raised it. */
  const appOf = (ask: Ask) =>
    rows.find((s) => s.id === (ask.authoritySession ?? ask.session))?.app ??
    (ask.principal.kind === 'app' ? ask.principal.id : null);
  const shownFor = (ask: Ask) =>
    [ask.session, ask.authoritySession].some((s) => s && shownSessions.has(s));
  const paged = new Map<string, Ask[]>();
  const over = new Map<string, Ask[]>();
  const floatingAsks: Ask[] = [];
  for (const ask of asks) {
    if (shownFor(ask)) continue;
    const app = appOf(ask);
    const page = app ? pageOf.get(app) : undefined;
    const tab = app ? tabOfApp.get(app) : undefined;
    if (app && page) paged.set(app, [...(paged.get(app) ?? []), ask]);
    else if (tab) over.set(tab, [...(over.get(tab) ?? []), ask]);
    else floatingAsks.push(ask);
  }

  /** Answers a request: it leaves the window at once, except a form the
   *  person sends, which stays until the platform takes its values and
   *  shows the platform's words when it refuses them. */
  const answerAsk = async (ask: Ask, answer: AskAnswer): Promise<string | null> => {
    const drop = () => setAsks((open) => open.filter((a) => a.id !== ask.id));
    if (levels) {
      const app = appOf(ask);
      const answered = approvalAnswered(ask, answer, (app && levels.apps[app]) || levels.global);
      if (answered) record(answered);
    }
    if (ask.kind === 'elicitation' && answer.allow) {
      try {
        await client.asks.answer(ask.id, answer);
        drop();
        return null;
      } catch (e) {
        if (e instanceof ClientError && e.code === 'not-found') {
          drop();
          return null;
        }
        return problemWords(e);
      }
    }
    drop();
    // Sign in on an app's sign-in card is this window's to run: its start
    // answers the card, then the browser opens. A second press on the same
    // card starts nothing.
    const login = ask.kind === 'app.login' && answer.allow ? ask.facts.login : undefined;
    if (login) {
      if (signingIn.current.has(login)) return null;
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
      return null;
    }
    // An answer to a request that is closed only drops it; any other
    // refusal leaves it open, and the notice gives the reason.
    void client.asks.answer(ask.id, answer).catch((e: unknown) => {
      void refreshAsks();
      if (e instanceof ClientError && e.code === 'not-found') return;
      window.hearthscale.notify({ title: 'Your answer was not saved', body: problemWords(e) });
    });
    return null;
  };
  /** The words that answer the first of these requests, when it is the
   *  agent's question. */
  const wordsFor = (list: Ask[]) => {
    const ask = list[0];
    return ask?.kind === 'question'
      ? (text: string) => void answerAsk(ask, { allow: true, text })
      : undefined;
  };
  const pickFor = (shape: 'folder' | 'file') =>
    shape === 'folder' ? window.hearthscale.pickFolder() : window.hearthscale.pickFile();
  /** The person's own files or folders for a form's resource field, each
   *  as its `file:` address under its name. */
  const pickOwn = async (own: OwnResources, multiple: boolean): Promise<FormResource[]> => {
    const extensions = own.accept ? extensionsFor(own.accept) : undefined;
    const paths =
      own.kind === 'directory'
        ? [await window.hearthscale.pickFolder()].filter((p): p is string => p !== null)
        : await window.hearthscale.pickFiles({
            ...(extensions?.length && { extensions }),
            multiple,
          });
    return paths.map(ownResource);
  };
  /** What the preview of a resource of a form shows: the view of the
   *  result of the server's tool, with the tool's input, or the text of
   *  the server's resource. */
  const previewOf = async (ask: Ask, field: string, resource: FormResource) => {
    const result = await client.asks.preview(ask.id, { field, uri: resource.uri });
    if (!result.view) {
      const text = result.content.flatMap((part) => (part.kind === 'text' ? [part.text] : []));
      return <pre className="hs-ask-command hs-scroll">{text.join('\n')}</pre>;
    }
    return (
      <div className="hs-ask-preview-view">
        <ViewFrame
          target={{
            app: result.view.app,
            view: result.view.id,
            arguments: resource.preview?.kind === 'tool' ? resource.preview.arguments : {},
            result: {
              content: result.content,
              ...(result.structured && { structured: result.structured }),
              isError: false,
            },
          }}
          source={panels.views}
        />
      </div>
    );
  };
  /** The panel of the first of several requests at one place, in one tab
   *  or over the workspace; a docked one counts presses from when it
   *  appeared or its place last moved. Only the panel of the focused tile,
   *  or the one over the workspace, answers keys. A request of another
   *  conversation than the one `shown` where it docks names its own. */
  const askPanel = (
    list: Ask[],
    placement: 'docked' | 'floating',
    place: string | null,
    movedAt = 0,
    shown: string | null = null,
  ) => {
    const ask = list[0];
    if (!ask) return null;
    const owner = ask.principal.kind === 'app' ? ask.principal.id : 'Hearthscale';
    const asker = apps.find((a) => a.id === owner);
    const name = asker?.manifest.name ?? owner;
    const helper =
      ask.session && ask.session !== ask.authoritySession
        ? children.find((s) => s.id === ask.session)?.title
        : undefined;
    const root = ask.authoritySession ?? ask.session;
    const conversation =
      root && shown !== ask.session && shown !== root
        ? rows.find((s) => s.id === root)?.title
        : undefined;
    return (
      <AskPanel
        key={ask.id}
        ask={ask}
        appName={name}
        network={offline ? NO_HOSTS : (asker?.manifest.environment?.network ?? NO_HOSTS)}
        {...(helper && { helper })}
        {...(conversation && { conversation })}
        count={list.length}
        placement={placement}
        since={Math.max(firstShown(ask.id, `${placement}:${place ?? ''}`), movedAt)}
        keys={place === null || (place === keyedTab && floatingAsks.length === 0)}
        onAnswer={(answer) => answerAsk(ask, answer)}
        onPick={pickFor}
        onPickOwn={pickOwn}
        renderPreview={(field, resource) => previewOf(ask, field, resource)}
        readPicture={window.hearthscale.formPicture}
      />
    );
  };

  /** What the composer of a chat in a tab docks: the requests of the
   *  conversation it shows, with `paged`, the app's requests a page docks
   *  on it, and the proposals of its conversation. */
  const dockOf = (
    tab: string,
    session: string | null,
    extra: Ask[] = [],
    movedAt = 0,
  ): ChatDock => {
    if (modals.of(tab)) return { answering: false };
    const own = session
      ? asks.filter((a) => a.session === session || a.authoritySession === session)
      : [];
    const list = [...own, ...extra];
    const held = session ? (suggestions[session] ?? []) : [];
    const answerText = wordsFor(list);
    return {
      ...((list.length > 0 || held.length > 0) && {
        dock: (
          <>
            {askPanel(list, 'docked', tab, movedAt, session)}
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
        ),
      }),
      answering: list.length > 0,
      ...(answerText && { answerText }),
    };
  };
  /** The requests of an app that its page docks, when that page lies in
   *  this tab. */
  const pagedOf = (app: string, tab: string): Ask[] =>
    pageOf.get(app) === tab ? (paged.get(app) ?? []) : [];
  /** The requests that float over this tab's tile. */
  const floatOver = (tab: string): ReactNode => {
    const list = over.get(tab);
    return list ? <div className="hs-ask-float">{askPanel(list, 'floating', tab)}</div> : null;
  };
  return {
    reportPage,
    floatingAsks,
    askPanel,
    dockOf,
    pagedOf,
    floatOver,
  };
}

export type AsksState = ReturnType<typeof useAsks>;
