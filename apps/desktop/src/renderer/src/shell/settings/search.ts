/**
 * The settings search index: one hit per page and per named row, the fixed
 * rows written here and the rest generated from the apps, themes,
 * connectors, grants and schedules already loaded. A hit names the row it
 * lands on through `data-row`.
 */
import { useEffect, useMemo, useState } from 'react';
import type { AppCatalogEntry, ConnectorInfo, Grant } from '@hearthscale/contract';
import { listConnectors, listGrants, listSchedules, type ScheduleRow } from '../../api.ts';
import { CORE_PAGES } from './corePages.tsx';
import { COMMANDS, displayCombo } from '../keybindings.ts';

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
    id: 'device',
    page: 'providers',
    title: 'This device',
    sub: 'Local runtime — models run on your hardware',
  },
  {
    id: 'install',
    page: 'connectors',
    title: 'Install a connector',
    sub: 'A command or a URL, granted per app',
    keywords: 'mcp server',
  },
  {
    id: 'sandbox',
    page: 'permissions',
    title: 'The sandbox',
    sub: 'Reads, writes, network and processes',
  },
  {
    id: 'level',
    page: 'permissions',
    title: 'Permission level',
    sub: 'Manual, Auto or Skip all',
    keywords: 'approve trust skip',
  },
  {
    id: 'access',
    page: 'permissions',
    title: 'Access',
    sub: 'Which app may read which folders and sites',
    keywords: 'grant path root folder website origin',
  },
  {
    id: 'readers',
    page: 'permissions',
    title: 'File readers',
    sub: 'Which app reads a file format for every app',
  },
  {
    id: 'grant',
    page: 'permissions',
    title: 'Grant a folder',
    sub: 'Pick a folder on the platform machine',
  },
  ...COMMANDS.map((c) => ({
    id: `k-${c.id}`,
    page: 'keys',
    title: c.title,
    sub: c.default ? displayCombo(c.default) : 'Not set',
    keywords: 'shortcut key',
  })),
];

export function useSettingsIndex(apps: AppCatalogEntry[], open: boolean): SettingsHit[] {
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  useEffect(() => {
    if (!open) return;
    void listConnectors()
      .then(setConnectors)
      .catch(() => {});
    void listGrants()
      .then(setGrants)
      .catch(() => {});
    void listSchedules()
      .then(setSchedules)
      .catch(() => {});
  }, [open]);

  return useMemo(() => {
    const themes = open ? window.hearthscale.listColourways() : [];
    return [
      ...CORE_PAGES.map((p) => ({ id: 'page', page: p.id, title: p.name })),
      ...apps.map((a) => ({
        id: 'page',
        page: `p-${a.manifest.id}`,
        title: a.manifest.name,
        sub: a.manifest.description,
      })),
      ...FIXED,
      ...themes.map((t) => ({
        id: 'colourway',
        page: 'appearance',
        title: window.hearthscale.loadColourway(t)?.name ?? t,
        sub: 'Colourway',
      })),
      ...connectors.map((c) => ({
        id: `c-${c.config.id}`,
        page: 'connectors',
        title: c.config.id,
        sub: c.state.replace(/_/g, ' '),
        keywords: 'connector',
      })),
      ...grants.map((g) => ({
        id: grantRowId(g),
        page: 'permissions',
        title: g.subject,
        sub: g.principal.kind === 'app' ? g.principal.id : g.principal.kind,
        keywords: 'grant folder',
      })),
      ...schedules.map((s) => ({
        id: `s-${s.id}`,
        page: 'schedules',
        title: s.app,
        sub: s.prompt,
        keywords: 'schedule heartbeat',
      })),
    ];
  }, [apps, connectors, grants, schedules, open]);
}

export function grantRowId(g: Grant): string {
  return `g-${JSON.stringify(g.principal)}|${g.capability}|${g.subject}`;
}

export function searchSettings(index: SettingsHit[], query: string): SettingsHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return index.filter((h) =>
    `${h.title} ${h.sub ?? ''} ${h.keywords ?? ''}`.toLowerCase().includes(q),
  );
}
