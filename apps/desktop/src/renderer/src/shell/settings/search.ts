/**
 * The settings search index: one hit per page and per named row, the fixed
 * rows written here and the rest generated from the themes already on the
 * machine. A hit names the row it lands on through `data-row`.
 */
import { useMemo } from 'react';
import { CORE_PAGES, appPage } from './corePages.tsx';
import { COMMANDS } from '../../../../shared/commands.ts';
import { displayCombo } from '../keybindings.ts';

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
    id: 'launch',
    page: 'general',
    title: 'Launch at startup',
    sub: 'Start Hearthscale when you log in',
  },
  {
    id: 'minimized',
    page: 'general',
    title: 'Start minimized',
    sub: 'Open in the tray without a window',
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
    id: 'install',
    page: 'connectors',
    title: 'Install a connector',
    sub: 'An MCP server by address, or a folder on this computer',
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
    sub: 'The models this computer runs itself, and its Server',
    keywords: 'server engine local models device hearthd',
  },
  {
    id: 'add-computer',
    page: 'providers',
    title: 'Add a computer',
    sub: 'A Server on your account that serves models to this one',
    keywords: 'server remote computer iroh pair account',
  },
  {
    id: 'add',
    page: 'providers',
    title: 'Add provider',
    sub: 'An OpenAI-compatible endpoint with a key',
    keywords: 'cloud api key endpoint openai openrouter',
  },
  {
    id: 'roles',
    page: 'providers',
    title: 'Defaults',
    sub: 'The model each kind of work runs on',
    keywords: 'role chat utility image speech transcription music embedding default model',
  },
  {
    id: 'sandbox',
    page: 'permissions',
    title: 'The fence',
    sub: 'What holds a shell command: the probe’s two tries and the setup step',
    keywords: 'sandbox fence shell command security',
  },
  {
    id: 'level',
    page: 'permissions',
    title: 'Permission level',
    sub: 'Supervised, Auto or Full access, for every app or one',
    keywords: 'permission level supervised auto full access ask card',
  },
  {
    id: 'access',
    page: 'permissions',
    title: 'Access',
    sub: 'The folders each app may read or change, and the grant control',
    keywords: 'grants folders files read write revoke access',
  },
  ...COMMANDS.map((c) => ({
    id: `k-${c.id}`,
    page: 'keys',
    title: c.title,
    sub: c.default ? displayCombo(c.default) : 'Not set',
    keywords: 'shortcut key',
  })),
];

export function useSettingsIndex(
  open: boolean,
  apps: { id: string; name: string; description: string }[],
): SettingsHit[] {
  return useMemo(() => {
    // A theme folder is found once for every kind its files make it, and a
    // folder whose sheets failed the lint is found as none of them.
    const themes = open
      ? window.hearthscale.listThemes().filter((t) => t.problems.length === 0)
      : [];
    return [
      ...CORE_PAGES.map((p) => ({ id: 'page', page: p.id, title: p.name })),
      ...apps.map((a) => ({ id: 'page', page: appPage(a.id), title: a.name, sub: a.description })),
      ...FIXED,
      ...themes.flatMap((t) =>
        (
          [
            [t.css !== null, 'theme', 'Theme'],
            [t.light !== null && t.dark !== null, 'colourway', 'Colourway'],
            [t.icons !== null, 'icons', 'Icon set'],
            [t.font !== null, 'font', 'Font'],
          ] as const
        )
          .filter(([holds]) => holds)
          .map(([, id, sub]) => ({ id, page: 'appearance', title: t.name, sub })),
      ),
    ];
  }, [open, apps]);
}

export function searchSettings(index: SettingsHit[], query: string): SettingsHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return index.filter((h) =>
    `${h.title} ${h.sub ?? ''} ${h.keywords ?? ''}`.toLowerCase().includes(q),
  );
}
