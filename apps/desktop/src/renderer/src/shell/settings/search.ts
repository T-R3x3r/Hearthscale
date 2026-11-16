/**
 * The settings search index: one hit per page and per named row, and the
 * names the trail shows for pages with a name of their own. The fixed rows
 * are written here; the rest come from the apps, from the commands and
 * the keys bound to them, from the themes, icon sets and fonts on the
 * machine and from the connectors, grants, skills, providers, removed
 * apps' leftovers and coding tools of the model API the platform holds,
 * read on every page while Settings is open. A hit names
 * the row it lands on through `data-row`.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AccountListing,
  AppLeftover,
  AppRecord,
  ConnectorInfo,
  Grant,
  ModelApiState,
  PlatformEvent,
  ProviderSummary,
  SkillRow,
} from '@hearthscale/contract';
import { client } from '../../platform.ts';
import { CORE_PAGES, appPage, connectorPage, skillPage, type PageNames } from './corePages.tsx';
import { grantRowId, grantWords, type GrantNames } from './GrantGroups.tsx';
import { COMMANDS } from '../../../../shared/commands.ts';
import { COMPOSER_KEYS, bindingOf, displayCombo, useKeybindingOverrides } from '../keybindings.ts';
import { fileRowId } from './pages/General.tsx';
import { remembers } from './pages/Memory.tsx';

export interface SettingsHit {
  /** The `data-row` of the row the hit lands on; `page` for the page itself. */
  id: string;
  page: string;
  title: string;
  sub?: string;
  keywords?: string;
}

const FIXED: SettingsHit[] = [
  {
    id: 'server-startup',
    page: 'general',
    title: 'Start Server automatically',
    sub: 'Start the local Server with Hearthscale and restart it after shutdown',
    keywords: 'inference local models start stop shutdown restart automatic',
  },
  {
    id: 'browser',
    page: 'general',
    title: 'Open web links in',
    keywords: 'browser web links default system pages',
  },
  {
    id: 'services',
    page: 'general',
    title: 'Services',
    sub: 'Apps that run from boot with no window',
    keywords: 'service background running app',
  },
  {
    id: 'onboarding',
    page: 'general',
    title: 'Show onboarding',
    sub: 'The first-run steps again',
    keywords: 'introduction walkthrough welcome first run setup',
  },
  {
    id: 'launch',
    page: 'general',
    title: 'Launch at startup',
    sub: 'Open Hearthscale when you sign in',
    keywords: 'login sign in boot autostart',
  },
  {
    id: 'minimized',
    page: 'general',
    title: 'Start minimized',
    sub: 'At sign-in, open in the tray without a window',
    keywords: 'tray hidden login sign in',
  },
  {
    id: 'updates',
    page: 'general',
    title: 'Check for updates automatically',
    sub: 'Ask the release feed every six hours',
    keywords: 'update version release restart',
  },
  {
    id: 'version',
    page: 'general',
    title: 'Hearthscale version',
    sub: 'The build this machine runs, and a manual check',
    keywords: 'update release notes',
  },
  {
    id: 'scheme',
    page: 'appearance',
    title: 'Colour scheme',
    sub: 'System, light or dark',
    keywords: 'mode theme color',
  },
  {
    id: 'theme',
    page: 'appearance',
    title: 'Theme',
    sub: 'The built-in look or a folder that reshapes it',
    keywords: 'theme shape corners icons font skin',
  },
  {
    id: 'colourway',
    page: 'appearance',
    title: 'Colourway',
    sub: 'The built-in look or a recolour',
    keywords: 'theme color palette accent',
  },
  {
    id: 'icons',
    page: 'appearance',
    title: 'Icon set',
    sub: 'Default, or a set from the icons folder',
    keywords: 'icons glyphs marks',
  },
  {
    id: 'font',
    page: 'appearance',
    title: 'Font',
    sub: 'Default, or a font from the fonts folder',
    keywords: 'typeface typography',
  },
  {
    id: 'glass',
    page: 'appearance',
    title: 'Glass opacity',
    sub: 'How solid the frosted surfaces are',
    keywords: 'blur transparent',
  },
  {
    id: 'uisize',
    page: 'appearance',
    title: 'Interface size',
    sub: 'Everything outside the conversation',
    keywords: 'zoom font typography',
  },
  {
    id: 'chatsize',
    page: 'appearance',
    title: 'Chat text size',
    sub: 'The conversation body text',
    keywords: 'font typography',
  },
  {
    id: 'replies',
    page: 'appearance',
    title: 'Replies appear',
    sub: 'Word by word, or a paragraph at a time',
    keywords: 'streaming tokens paragraphs answer',
  },
  {
    id: 'install',
    page: 'connectors',
    title: 'Install a connector',
    sub: 'An MCP server by address, or a folder on this device',
    keywords: 'mcp server http stdio folder tools',
  },
  {
    id: 'memory-switch',
    page: 'memory',
    title: 'Memory',
    sub: 'Whether agents keep notes between conversations',
    keywords: 'remember notes facts forget off',
  },
  {
    id: 'add-place',
    page: 'search',
    title: 'Add a place to file search',
    sub: 'A folder, or every file on this device',
    keywords: 'index search files folder device documents pdf meanings words places',
  },
  {
    id: 'share-reports',
    page: 'privacy',
    title: 'Share usage data',
    sub: 'Which features you use and how models run, and see what is sent',
    keywords:
      'telemetry data statistics usage share send report daily performance hardware analytics benchmark speed off',
  },
  {
    id: 'stop-all',
    page: 'sensors',
    title: 'Stop all sensors and actions',
    sub: 'Every capture, watch and action of every app',
    keywords:
      'microphone screen capture record sound clipboard typing keys desktop sensors actions log stop',
  },
  {
    id: 'skills-list',
    page: 'skills',
    title: 'Skills',
    sub: 'The skill folders agents can read',
    keywords: 'SKILL.md agent skills folder',
  },
  {
    id: 'device',
    page: 'providers',
    title: 'This device',
    sub: 'The models that run on this device, and the Server',
    keywords: 'server engine local models device hearthd',
  },
  {
    id: 'add-computer',
    page: 'providers',
    title: 'Add a device',
    sub: 'Use the models of a Server that is not on your account',
    keywords: 'server remote device computer iroh pair account',
  },
  {
    id: 'add',
    page: 'providers',
    title: 'Add a service',
    sub: "A cloud service, or a server on your network, that answers like OpenAI's",
    keywords: 'provider cloud api key endpoint openai openrouter',
  },
  {
    id: 'settings',
    page: 'model-api',
    title: 'Let programs on this device use your models',
    keywords: 'model api local server port openai anthropic programs coding tools',
  },
  // The address and the token show only while the model API is on, so
  // their hits land on its switch, which heads their card.
  {
    id: 'settings',
    page: 'model-api',
    title: 'Model API address',
    keywords: 'model api address url port base copy',
  },
  {
    id: 'settings',
    page: 'model-api',
    title: 'Model API token',
    keywords: 'model api token key secret bearer copy new',
  },
  {
    id: 'roles',
    page: 'providers',
    title: 'Defaults',
    sub: 'The model each kind of work runs on',
    keywords:
      'role chat utility image video speech transcription music embedding rerank default model',
  },
  {
    id: 'sandbox',
    page: 'permissions',
    title: 'The fence',
    sub: 'What holds a shell command: its three tries and the setup step',
    keywords: 'sandbox fence shell command security',
  },
  {
    id: 'level',
    page: 'permissions',
    title: 'Permission level',
    sub: 'Supervised, Auto or Full access, for every app or one',
    keywords: 'permission level supervised auto full access bypass ask card',
  },
  {
    id: 'access',
    page: 'permissions',
    title: 'Access',
    sub: 'What each app may reach: folders and files, websites, connectors, terminals',
    keywords: 'grants folders files websites connectors terminals read write revoke access',
  },
  {
    id: 'grant',
    page: 'permissions',
    title: 'Grant access',
    sub: 'Choose a file or a folder and the apps that may open it',
    keywords: 'grant access file folder read write apps',
  },
  {
    id: 'remote-control',
    page: 'permissions',
    title: 'Let paired devices control this device',
    keywords: 'remote control pair paired devices computers drive endpoint id unpair',
  },
  {
    id: 'readers',
    page: 'permissions',
    title: 'File readers',
    sub: 'The file formats apps read, and which of them read for every app',
    keywords: 'reader readers file format extension convert',
  },
];

export function useSettingsIndex(
  /** The settings page on screen, or null while Settings is closed; every
   *  page reads the names again. */
  page: string | null,
  apps: AppRecord[],
  /** The platform's events; a change to what the index names reads it again. */
  subscribe: (fn: (event: PlatformEvent) => void) => () => void,
  /** The person's default app for each kind of file, by its extension. */
  fileDefaults: Record<string, string> | undefined,
): { hits: SettingsHit[]; names: PageNames } {
  const overrides = useKeybindingOverrides();
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [accounts, setAccounts] = useState<AccountListing[]>([]);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [skills, setSkills] = useState<SkillRow[]>([]);
  const [providers, setProviders] = useState<ProviderSummary[]>([]);
  const [leftovers, setLeftovers] = useState<AppLeftover[]>([]);
  const [codingTools, setCodingTools] = useState<ModelApiState['tools']>([]);
  const load = useCallback(() => {
    void client.connectors
      .list()
      .then(setConnectors)
      .catch(() => {});
    void client.accounts
      .list()
      .then(setAccounts)
      .catch(() => {});
    void client.grants
      .list()
      .then(setGrants)
      .catch(() => {});
    void client.skills
      .list()
      .then((index) => setSkills(index.skills))
      .catch(() => {});
    void client.providers
      .list()
      .then(setProviders)
      .catch(() => {});
    void client.apps
      .leftovers()
      .then(setLeftovers)
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (page === null) return;
    load();
    return subscribe((event) => {
      if (
        event.type === 'grant.changed' ||
        event.type === 'connector.changed' ||
        event.type === 'accounts.changed' ||
        event.type === 'app.changed' ||
        event.type === 'provider.changed'
      ) {
        load();
      }
    });
  }, [page, load, subscribe]);

  // The coding tools are the platform's own table, which holds while it
  // runs: they are read once while Settings is open.
  const open = page !== null;
  useEffect(() => {
    if (!open) return;
    void client.modelApi
      .state()
      .then((state) => setCodingTools(state.tools))
      .catch(() => {});
  }, [open]);

  // The folders on disk, read once for each page: a theme folder is found
  // once for every kind its files make it, and a folder whose sheets failed
  // the lint is found as none of them. A drop-in icon set or font wins a
  // name a theme also brings, as the Appearance page offers them.
  const folders = useMemo(
    () =>
      page === null
        ? { themes: [], iconSets: [], fontSets: [] }
        : {
            themes: window.hearthscale.listThemeKinds(),
            iconSets: window.hearthscale.listIconSets(),
            fontSets: window.hearthscale.listFontSets(),
          },
    [page],
  );

  return useMemo(() => {
    const { themes, iconSets, fontSets } = folders;
    const names: GrantNames = {
      app: (id) => apps.find((a) => a.id === id)?.manifest.name ?? id,
      connector: (id) => connectors.find((c) => c.config.id === id)?.config.name ?? id,
      account: (id) => accounts.find((a) => a.id === id)?.name ?? id,
    };
    const hits: SettingsHit[] = [
      ...CORE_PAGES.map((p) => ({ id: 'page', page: p.id, title: p.name })),
      ...apps.map((a) => ({
        id: 'page',
        page: appPage(a.id),
        title: a.manifest.name,
        sub: a.manifest.description,
      })),
      ...FIXED,
      ...Object.keys(fileDefaults ?? {}).map((kind) => ({
        id: fileRowId(kind),
        page: 'general',
        title: `Open ${kind} files in`,
        keywords: 'default app file kind system',
      })),
      ...(['send', 'newline'] as const).map((key) => ({
        id: `composer-${key}`,
        page: 'keys',
        title: key === 'send' ? 'Send message' : 'New line',
        sub: COMPOSER_KEYS[key],
        keywords: 'shortcut key composer',
      })),
      ...COMMANDS.map((c) => {
        const combo = bindingOf(c.id, overrides);
        return {
          id: `k-${c.id}`,
          page: 'keys',
          title: c.title,
          sub: combo ? displayCombo(combo) : 'Not set',
          keywords: 'shortcut key',
        };
      }),
      ...connectors.map((c) => ({
        id: 'page',
        page: connectorPage(c.config.id),
        title: c.config.name,
        sub: c.bindings.length
          ? `Attached to ${c.bindings.map((b) => names.app(b.app)).join(', ')}`
          : 'Not attached to any app',
        keywords: 'connector mcp tools',
      })),
      ...accounts.map((a) => ({
        id: `account-${a.id}`,
        page: 'connectors',
        title: a.name,
        sub: a.providerName,
        keywords: 'account sign in password',
      })),
      ...skills.map((s) => ({
        id: 'page',
        page: skillPage(s.app ?? 'user', s.name),
        title: s.title,
        sub: s.description,
        keywords: `skill ${s.name} ${s.app ? names.app(s.app) : 'your skills'}`,
      })),
      ...grants
        .filter((g) => g.right !== 'reader')
        .map((g) => {
          const words = grantWords(g, names);
          const holder = g.principal.kind === 'app' ? names.app(g.principal.id) : g.principal.kind;
          return {
            id: grantRowId(g),
            page: 'permissions',
            title: words.subject,
            sub: `${holder}: ${words.right}`,
            keywords: `grant access ${g.subject}`,
          };
        }),
      ...themes.flatMap((t) =>
        (
          [
            [t.theme, 'theme', 'Theme'],
            [t.colourway, 'colourway', 'Colourway'],
            [t.icons && !iconSets.some((s) => s.folder === t.folder), 'icons', 'Icon set'],
            [t.font && !fontSets.some((s) => s.folder === t.folder), 'font', 'Font'],
          ] as const
        )
          .filter(([holds]) => holds)
          .map(([, id, sub]) => ({ id, page: 'appearance', title: t.name, sub })),
      ),
      ...iconSets.map((set) => ({
        id: 'icons',
        page: 'appearance',
        title: set.name,
        sub: 'Icon set',
      })),
      ...fontSets.map((set) => ({ id: 'font', page: 'appearance', title: set.name, sub: 'Font' })),
      ...apps.filter(remembers).map((a) => ({
        id: `memory-user-${a.id}`,
        page: 'memory',
        title: `${a.manifest.name} reads your notes outside projects`,
        sub: 'Your user-wide notes',
        keywords: 'memory notes user-wide',
      })),
      ...leftovers.map((row) => ({
        id: `leftover:${row.id}`,
        page: 'permissions',
        title: row.id,
        sub: 'Left behind by a removed app',
        keywords: 'left behind removed app leftovers data delete',
      })),
      ...codingTools.map((t) => ({
        id: `model-api-${t.tool}`,
        page: 'model-api',
        title: t.name,
        keywords: `coding tool terminal folder ${t.tool}`,
      })),
      ...providers
        .filter((p) => p.kind !== 'hearthd' || p.remote)
        .map((p) => ({
          id: p.id,
          page: 'providers',
          title: p.label,
          sub:
            p.kind === 'hearthd'
              ? 'Another device'
              : p.kind === 'openai-compatible'
                ? 'A service'
                : 'A runtime on this device',
          keywords: 'provider models',
        })),
    ];
    return {
      hits,
      names: {
        apps: apps.map((a) => ({ id: a.id, name: a.manifest.name })),
        connectors: connectors.map((c) => ({ id: c.config.id, name: c.config.name })),
        skills: skills.map((s) => ({ owner: s.app ?? 'user', name: s.name, title: s.title })),
      },
    };
  }, [
    folders,
    apps,
    connectors,
    accounts,
    grants,
    skills,
    providers,
    leftovers,
    codingTools,
    overrides,
    fileDefaults,
  ]);
}

export function searchSettings(index: SettingsHit[], query: string): SettingsHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return index.filter((h) =>
    `${h.title} ${h.sub ?? ''} ${h.keywords ?? ''}`.toLowerCase().includes(q),
  );
}
