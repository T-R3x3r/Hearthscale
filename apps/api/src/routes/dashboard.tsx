import type { ReactNode } from 'react';
import express, { Router, type Request, type Response } from 'express';
import {
  BrainGlyph,
  Button,
  ChartGlyph,
  ClockGlyph,
  DashboardFrame,
  DashboardNote,
  GlobeGlyph,
  GraphicsGlyph,
  LaptopGlyph,
  MarketGlyph,
  NetworkGlyph,
  PersonGlyph,
  ReportGlyph,
  StarGlyph,
  TrashGlyph,
  type DashboardFrameProps,
  type DashboardPage,
} from '@hearthscale/ui/server';
import { eq } from 'drizzle-orm';
import { marketEntry } from '@hearthscale/db';
import { admitAdmin, type AdminRefusal } from '../auth/admin.js';
import { config, missingPostHogQuery } from '../config.js';
import { getDb } from '../db/client.js';
import { accounts } from '../dashboard/accounts.js';
import { installReportDetails, installReports } from '../dashboard/install-reports.js';
import { deviceDetails, deviceList, exclude, include } from '../dashboard/devices.js';
import { marketplace, type Said } from '../dashboard/marketplace.js';
import {
  removeListing,
  restoreListing,
  scanAgain,
  setFeatured,
  type Change,
} from '../market/admin.js';
import type { PublishedEntry } from '../market/scan.js';
import { models } from '../dashboard/models.js';
import { recommendedModels } from '../dashboard/recommendations.js';
import {
  addPart,
  addRow,
  deletePart,
  deleteRow,
  flipLicense,
  flipPartLicense,
  hide,
  pinFirst,
  raisePart,
  refreshNow,
  setGraphicsFloor,
  setSpeedFloor,
  setContextTokens,
  show,
  takeFirstPart,
  takeFirstRanking,
  takeFirstRow,
  unpin,
} from '../models/admin.js';
import { overview } from '../dashboard/overview.js';
import { performance } from '../dashboard/performance.js';
import type { Page } from '../dashboard/parts.js';
import { Unread } from '../dashboard/read.js';
import { servers } from '../dashboard/servers.js';
import { usage } from '../dashboard/usage.js';
import { website } from '../dashboard/website.js';
import { htmlPage, PAGE_POLICY } from '../page.js';

/**
 * The usage dashboard, which the api serves to every request for the
 * dashboard's host (`config.dashboardOrigin`) and to admins alone: a caller
 * with no session goes to the site's sign-in, which returns here, and a
 * signed-in account that is not an admin is refused. Each page reads
 * PostHog with HogQL through the personal key, which stays in the api, or
 * the database: the accounts, the listings and the install reports.
 */
export const dashboardRouter: Router = Router({ strict: true });

/** What a page says of the action it was sent back from, from the query
 *  its redirect named. */
const saidOf = (req: Request): Said | undefined =>
  typeof req.query.said === 'string'
    ? { ok: req.query.ok === 'true', words: req.query.said }
    : undefined;

/** The pages, each read on every request; a page that `needsUsage` shows
 *  nothing until the api may query PostHog. */
const PAGES: {
  path: string;
  name: string;
  icon: ReactNode;
  needsUsage: boolean;
  read: (req: Request) => Promise<Page>;
}[] = [
  {
    path: '/',
    name: 'Overview',
    icon: <ChartGlyph size={14} />,
    needsUsage: true,
    read: overview,
  },
  {
    path: '/devices',
    name: 'Devices',
    icon: <LaptopGlyph size={14} />,
    needsUsage: true,
    read: (req) => deviceList(saidOf(req)),
  },
  {
    path: '/usage',
    name: 'Usage',
    icon: <ClockGlyph size={14} />,
    needsUsage: true,
    read: usage,
  },
  {
    path: '/install-reports',
    name: 'Install reports',
    icon: <ReportGlyph size={14} />,
    needsUsage: false,
    read: installReports,
  },
  {
    path: '/accounts',
    name: 'Accounts',
    icon: <PersonGlyph size={14} />,
    needsUsage: true,
    read: accounts,
  },
  {
    path: '/servers',
    name: 'Servers',
    icon: <NetworkGlyph size={14} />,
    needsUsage: true,
    read: servers,
  },
  {
    path: '/models',
    name: 'Models and hardware',
    icon: <BrainGlyph size={14} />,
    needsUsage: true,
    read: models,
  },
  {
    path: '/performance',
    name: 'Model performance',
    icon: <GraphicsGlyph size={14} />,
    needsUsage: true,
    read: performance,
  },
  {
    path: '/recommended-models',
    name: 'Recommended models',
    icon: <StarGlyph size={14} />,
    needsUsage: false,
    read: (req) => recommendedModels(saidOf(req)),
  },
  {
    path: '/marketplace',
    name: 'Marketplace',
    icon: <MarketGlyph size={14} />,
    needsUsage: false,
    read: (req) => marketplace(saidOf(req)),
  },
  {
    path: '/website',
    name: 'Website',
    icon: <GlobeGlyph size={14} />,
    needsUsage: true,
    read: website,
  },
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
  dashboardRouter.get(page.path, async (req, res) => {
    const missing = missingPostHogQuery();
    if (page.needsUsage && missing.length > 0) {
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
      shown = await page.read(req);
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

/** One install report in full. */
dashboardRouter.get('/install-reports/:id', async (req, res) => {
  const id = String(req.params.id);
  const shown = await installReportDetails(id);
  if (!shown) {
    return res
      .status(404)
      .send(notice('Not found', `There is no install report ${id}.`, LINKS, '/install-reports'));
  }
  return res.send(
    dashboardPage({
      home: '/',
      pages: LINKS,
      current: '/install-reports',
      title: shown.title,
      children: shown.body,
    }),
  );
});

/** One device in full. */
dashboardRouter.get('/devices/:id', async (req, res) => {
  const id = String(req.params.id);
  let shown: Page | null;
  try {
    shown = missingPostHogQuery().length > 0 ? null : await deviceDetails(id);
  } catch (error) {
    if (!(error instanceof Unread)) throw error;
    return res.status(error.status).send(notice('No usage data', error.message, LINKS, '/devices'));
  }
  if (!shown) {
    return res
      .status(404)
      .send(notice('Not found', `No device ${id} sent usage data.`, LINKS, '/devices'));
  }
  return res.send(
    dashboardPage({
      home: '/',
      pages: LINKS,
      current: '/devices',
      title: shown.title,
      children: shown.body,
    }),
  );
});

/** Excludes a device from the figures or counts it again, and returns to
 *  the list, which says what happened. A post from another origin changes
 *  nothing. */
dashboardRouter.post('/devices/:id/:verb', async (req, res) => {
  if (req.get('origin') !== config.dashboardOrigin) {
    return res
      .status(403)
      .send(notice('Not from this page', 'A change comes only from the dashboard itself.', LINKS));
  }
  const verb = String(req.params.verb);
  const change = verb === 'exclude' ? exclude : verb === 'include' ? include : null;
  if (!change) {
    return res
      .status(404)
      .send(notice('Not found', 'The usage dashboard has no such page.', LINKS));
  }
  const done = await change(String(req.params.id));
  return res.redirect(
    303,
    `/devices?${new URLSearchParams({ said: done.words, ok: String(done.ok) })}`,
  );
});

// ---- The Marketplace's changes -------------------------------------------

/** The changes an admin makes to a listing, each by a form's post. */
const CHANGES: Record<string, (id: string) => Promise<Change>> = {
  feature: (id) => setFeatured(id, true),
  unfeature: (id) => setFeatured(id, false),
  scan: scanAgain,
  remove: removeListing,
  restore: restoreListing,
};

/** Asks before a listing leaves the Marketplace. */
dashboardRouter.get('/marketplace/:id/remove', async (req, res) => {
  const id = String(req.params.id);
  const db = getDb();
  const [row] = db
    ? await db.select({ entry: marketEntry.entry }).from(marketEntry).where(eq(marketEntry.id, id))
    : [];
  if (!row) {
    return res
      .status(404)
      .send(notice('Not found', `There is no listing ${id}.`, LINKS, '/marketplace'));
  }
  const name = (row.entry as PublishedEntry | null)?.name ?? id;
  return res.send(
    dashboardPage({
      home: '/',
      pages: LINKS,
      current: '/marketplace',
      title: `Remove ${name}?`,
      centered: true,
      children: (
        <>
          <DashboardNote>
            {name} leaves the Marketplace. Copies already installed keep working, and it can be
            restored later.
          </DashboardNote>
          <div className="hs-dashboard-actions">
            <Button href={`/marketplace#listing-${id}`} size="md">
              Cancel
            </Button>
            <form method="post" action={`/marketplace/${encodeURIComponent(id)}/remove`}>
              <Button type="submit" variant="danger" size="md" icon={<TrashGlyph size={14} />}>
                Remove {name}
              </Button>
            </form>
          </div>
        </>
      ),
    }),
  );
});

/** Makes one change and returns to the Marketplace page, which says what
 *  happened. A post from another origin changes nothing. */
dashboardRouter.post('/marketplace/:id/:verb', async (req, res) => {
  if (req.get('origin') !== config.dashboardOrigin) {
    return res
      .status(403)
      .send(notice('Not from this page', 'A change comes only from the dashboard itself.', LINKS));
  }
  const change = CHANGES[String(req.params.verb)];
  if (!change) {
    return res
      .status(404)
      .send(notice('Not found', 'The usage dashboard has no such page.', LINKS));
  }
  const id = String(req.params.id);
  const done = await change(id);
  const said = new URLSearchParams({ said: done.words, ok: String(done.ok) });
  return res.redirect(303, `/marketplace?${said}#listing-${id}`);
});

// ---- The recommended models' changes ----------------------------------------

/** The changes an admin makes to one model, each by a form's post. */
const MODEL_CHANGES: Record<string, (id: string, form: Record<string, string>) => Promise<Change>> =
  {
    pin: pinFirst,
    unpin,
    hide,
    show,
    licence: flipLicense,
    delete: deleteRow,
    graphics: (id, form) => setGraphicsFloor(id, form.mib ?? ''),
    'first-data': takeFirstRow,
  };

/** Makes one change and returns to the page, which says what happened. A post
 *  from another origin changes nothing. */
function modelChange(
  req: Request,
  res: Response,
  change: () => Promise<Change>,
): Promise<unknown> | unknown {
  if (req.get('origin') !== config.dashboardOrigin) {
    return res
      .status(403)
      .send(notice('Not from this page', 'A change comes only from the dashboard itself.', LINKS));
  }
  return change().then((done) =>
    res.redirect(
      303,
      `/recommended-models?${new URLSearchParams({ said: done.words, ok: String(done.ok) })}`,
    ),
  );
}

const form = express.urlencoded({ extended: false, limit: '16kb' });

dashboardRouter.post('/recommended-models/refresh', (req, res) =>
  modelChange(req, res, refreshNow),
);
dashboardRouter.post('/recommended-models/floor', form, (req, res) =>
  modelChange(req, res, () => setSpeedFloor(String(req.body.floor ?? ''))),
);
dashboardRouter.post('/recommended-models/context', form, (req, res) =>
  modelChange(req, res, () => setContextTokens(String(req.body.context ?? ''))),
);
dashboardRouter.post('/recommended-models/ranking/first-data', (req, res) =>
  modelChange(req, res, takeFirstRanking),
);
dashboardRouter.post('/recommended-models/add', form, (req, res) =>
  modelChange(req, res, () => addRow(req.body as Record<string, unknown>)),
);
dashboardRouter.post('/recommended-models/parts/add', form, (req, res) =>
  modelChange(req, res, () => addPart(req.body as Record<string, unknown>)),
);
dashboardRouter.post('/recommended-models/parts/:id/up', (req, res) =>
  modelChange(req, res, () => raisePart(String(req.params.id))),
);
dashboardRouter.post('/recommended-models/parts/:id/licence', (req, res) =>
  modelChange(req, res, () => flipPartLicense(String(req.params.id))),
);
dashboardRouter.post('/recommended-models/parts/:id/delete', (req, res) =>
  modelChange(req, res, () => deletePart(String(req.params.id))),
);
dashboardRouter.post('/recommended-models/parts/:id/first-data', (req, res) =>
  modelChange(req, res, () => takeFirstPart(String(req.params.id))),
);
dashboardRouter.post('/recommended-models/:id/:verb', form, (req, res) => {
  const change = MODEL_CHANGES[String(req.params.verb)];
  if (!change) {
    return res
      .status(404)
      .send(notice('Not found', 'The usage dashboard has no such page.', LINKS));
  }
  return modelChange(req, res, () =>
    change(String(req.params.id), (req.body ?? {}) as Record<string, string>),
  );
});

dashboardRouter.use((_req, res) => {
  res.status(404).send(notice('Not found', 'The usage dashboard has no such page.', LINKS));
});
