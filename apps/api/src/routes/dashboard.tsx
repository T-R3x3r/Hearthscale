import type { ReactNode } from 'react';
import { Router, type Request, type Response } from 'express';
import {
  BrainGlyph,
  ChartGlyph,
  GlobeGlyph,
  LaptopGlyph,
  NavHeader,
  NavRow,
  NetworkGlyph,
  PersonGlyph,
  SettingsTitle,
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
import { htmlPage, messagePage } from '../page.js';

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
    res.status(status).send(messagePage(title, words));
  } else if (cookieReaches) {
    const back = `${config.dashboardOrigin}${req.originalUrl}`;
    res.redirect(`${config.publicUrl}/account?returnTo=${encodeURIComponent(back)}`);
  } else {
    // A sign-in whose cookie never reaches this host would send the
    // visitor back here signed out, round after round.
    res
      .status(503)
      .send(
        messagePage(
          'No sign-in here',
          `The site's sign-in does not reach ${host} until SITE_DOMAIN names the domain both lie under.`,
        ),
      );
  }
}

dashboardRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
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
          messagePage(
            'No usage data',
            `The api reads no usage data from PostHog until ${
              missing.length === 1
                ? `${missing[0]} is`
                : `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)} are`
            } set.`,
          ),
        );
    }
    let shown: Page;
    try {
      shown = await page.read();
    } catch (error) {
      if (!(error instanceof Unread)) throw error;
      return res.status(error.status).send(messagePage('No usage data', error.message));
    }
    return res.send(
      htmlPage(
        shown.title,
        <div className="hs-page" style={{ height: '100%' }}>
          <nav className="hs-nav-column" aria-label="Usage">
            <NavHeader first>Usage</NavHeader>
            {PAGES.map((entry) => (
              <NavRow
                key={entry.path}
                icon={entry.icon}
                name={entry.name}
                selected={entry === page}
                href={entry.path}
              />
            ))}
          </nav>
          <main className="hs-page-main">
            <div className="hs-scroll hs-settings-scroll">
              <div className="hs-settings-content">
                <SettingsTitle title={shown.title} />
                {shown.body}
              </div>
            </div>
          </main>
        </div>,
        { height: '100dvh' },
      ),
    );
  });
}

dashboardRouter.use((_req, res) => {
  res.status(404).send(messagePage('Not found', 'The usage dashboard has no such page.'));
});
