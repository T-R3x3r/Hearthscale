import type { ReactNode } from 'react';
import { Router, type Request, type Response } from 'express';
import {
  BrainGlyph,
  ChartGlyph,
  DashboardFrame,
  DashboardNote,
  GlobeGlyph,
  LaptopGlyph,
  NetworkGlyph,
  PersonGlyph,
  type DashboardFrameProps,
  type DashboardPage,
} from '@hearthscale/ui/server';
import { admitAdmin, type AdminRefusal } from '../auth/admin.js';
import { config, missingPostHogQuery } from '../config.js';
import { accounts } from '../dashboard/accounts.js';
import { installations } from '../dashboard/installations.js';
import { models } from '../dashboard/models.js';
import { overview } from '../dashboard/overview.js';
import type { Page } from '../dashboard/parts.js';
import { Unread } from '../dashboard/read.js';
import { servers } from '../dashboard/servers.js';
import { website } from '../dashboard/website.js';
import { htmlPage, PAGE_POLICY } from '../page.js';

/**
 * The usage dashboard, which the api serves to every request for the
 * dashboard's host (`config.dashboardOrigin`) and to admins alone: a caller
 * with no session goes to the site's sign-in, which returns here, and a
 * signed-in account that is not an admin is refused. Each page reads
 * PostHog with HogQL through the personal key, which stays in the api, and
 * the accounts from the database.
 */
export const dashboardRouter: Router = Router({ strict: true });

const PAGES: { path: string; name: string; icon: ReactNode; read: () => Promise<Page> }[] = [
  { path: '/', name: 'Overview', icon: <ChartGlyph size={14} />, read: overview },
  {
    path: '/installations',
    name: 'Installations',
    icon: <LaptopGlyph size={14} />,
    read: installations,
  },
  { path: '/accounts', name: 'Accounts', icon: <PersonGlyph size={14} />, read: accounts },
  { path: '/servers', name: 'Servers', icon: <NetworkGlyph size={14} />, read: servers },
  {
    path: '/models',
    name: 'Models and hardware',
    icon: <BrainGlyph size={14} />,
    read: models,
  },
  { path: '/website', name: 'Website', icon: <GlobeGlyph size={14} />, read: website },
];

/** The links of the dashboard's bar, one per page. */
const LINKS: DashboardPage[] = PAGES.map(({ path, name, icon }) => ({ href: path, name, icon }));

/** A page of the dashboard as a whole document, in the dashboard's frame. */
function dashboardPage(frame: DashboardFrameProps): string {
  return htmlPage(frame.title, <DashboardFrame {...frame} />);
}

/** A page that says one thing: its title and a sentence in the middle of
 *  the window, under the bar with the dashboard's links where the visitor
 *  is an admin, and under the bar alone, its lockup leading to the site,
 *  where not. */
function notice(title: string, words: string, links: DashboardPage[], current?: string): string {
  return dashboardPage({
    home: links.length > 0 ? '/' : config.publicUrl,
    pages: links,
    current,
    title,
    centered: true,
    children: <DashboardNote>{words}</DashboardNote>,
  });
}

const REFUSALS: Record<Exclude<AdminRefusal, 401>, [string, string]> = {
  503: ['Not available', 'The api has no database, so it cannot tell who may see this page.'],
  403: ['Not for this account', 'This page is for the people who run Hearthscale.'],
};

/** The dashboard's host, which the site's sign-in cookie reaches only when
 *  the cookie is set for a domain both hosts lie under. */
const host = new URL(config.dashboardOrigin).hostname;
const cookieReaches = config.siteDomain !== '' && host.endsWith(`.${config.siteDomain}`);

function refuse(req: Request, res: Response, status: AdminRefusal): void {
  if (status !== 401) {
    const [title, words] = REFUSALS[status];
    res.status(status).send(notice(title, words, []));
  } else if (cookieReaches) {
    const back = `${config.dashboardOrigin}${req.originalUrl}`;
    res.redirect(`${config.publicUrl}/account?returnTo=${encodeURIComponent(back)}`);
  } else {
    // A sign-in whose cookie never reaches this host would send the
    // visitor back here signed out, round after round.
    res
      .status(503)
      .send(
        notice(
          'No sign-in here',
          `The site's sign-in does not reach ${host} until SITE_DOMAIN names the domain both lie under.`,
          [],
        ),
      );
  }
}

// The site's icons, which every page names, for any caller.
dashboardRouter.get(['/favicon.svg', '/favicon.ico'], (req, res) => {
  res.sendFile(req.path.slice(1), { root: config.frontendDist, maxAge: '1d' });
});
dashboardRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', PAGE_POLICY);
  next();
});
dashboardRouter.use(admitAdmin(refuse));

for (const page of PAGES) {
  dashboardRouter.get(page.path, async (_req, res) => {
    const missing = missingPostHogQuery();
    if (missing.length > 0) {
      return res
        .status(503)
        .send(
          notice(
            'No usage data',
            `The api reads no usage data from PostHog until ${
              missing.length === 1
                ? `${missing[0]} is`
                : `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)} are`
            } set.`,
            LINKS,
            page.path,
          ),
        );
    }
    let shown: Page;
    try {
      shown = await page.read();
    } catch (error) {
      if (!(error instanceof Unread)) throw error;
      return res
        .status(error.status)
        .send(notice('No usage data', error.message, LINKS, page.path));
    }
    return res.send(
      dashboardPage({
        home: '/',
        pages: LINKS,
        current: page.path,
        title: shown.title,
        children: shown.body,
      }),
    );
  });
}

dashboardRouter.use((_req, res) => {
  res.status(404).send(notice('Not found', 'The usage dashboard has no such page.', LINKS));
});
