/**
 * The authority routes: the open asks and their answers, the grants, the
 * levels, and the elevated sandbox setup. Every write here creates or
 * widens authority, so every route is surface scope but the list of
 * grants, which a realm reads for its own app.
 */
import { Hono } from 'hono';
import {
  PERMISSION_LEVEL_LABELS,
  RIGHTS,
  principalWords,
  type Grant,
  type LevelState,
  type PrincipalRef,
  type Right,
} from '@hearthscale/contract';
import type { AuthorityLog } from '../authority/log.ts';
import type { GrantStore } from '../authority/grants.ts';
import { isPermissionLevel, type LevelStore } from '../authority/levels.ts';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { Asks } from '../consent/asks.ts';
import { setupWindowsSandbox } from '../env/fence-windows.ts';
import type { ModelRegistry } from '../models/registry.ts';
import type { EventBus } from '../session/bus.ts';

export interface AuthorityRoutesOptions {
  asks: Asks;
  grants: GrantStore;
  levels: LevelStore;
  authority: AuthorityLog;
  bus: EventBus;
  models: ModelRegistry;
  catalogue: AppCatalogue;
}

function checkPrincipal(value: unknown): PrincipalRef {
  const p = value as { kind?: unknown; id?: unknown; host?: unknown };
  if (p?.kind === 'app' && typeof p.id === 'string' && p.id) return { kind: 'app', id: p.id };
  throw new Refusal('invalid', 'principal is { kind: "app", id }');
}

export function authorityRoutes(options: AuthorityRoutesOptions): Hono<{ Variables: Variables }> {
  const { asks, grants, levels, authority, bus, models, catalogue } = options;

  /** The levels with Auto's availability: Auto reviews on the utility
   *  role, so it is unavailable only while no model resolves for it. */
  const state = (): LevelState => {
    const utility = models.choose('utility');
    return { ...levels.get(), ...(typeof utility === 'string' && { autoUnavailable: utility }) };
  };
  // Auto's availability moves with the models, so a change of it is a
  // change of the levels the windows show.
  let autoUnavailable = state().autoUnavailable;
  bus.subscribe((event) => {
    if (event.type !== 'provider.changed') return;
    const now = state().autoUnavailable;
    if (now === autoUnavailable) return;
    autoUnavailable = now;
    bus.emit({ type: 'level.changed' });
  });
  const app = new Hono<{ Variables: Variables }>();

  app.get('/grants', scoped('surface', 'realm'), (c) => {
    const caller = c.get('caller');
    const all = grants.list();
    return c.json(
      caller.scope === 'realm'
        ? all.filter((g) => g.principal.kind === 'app' && g.principal.id === caller.realm.app)
        : all,
    );
  });

  app.use('*', scoped('surface'));

  app.get('/asks', (c) => c.json(asks.list()));

  app.post('/asks/:id', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      allow?: unknown;
      option?: unknown;
      path?: unknown;
      text?: unknown;
      content?: unknown;
    };
    if (typeof body.allow !== 'boolean') throw new Refusal('invalid', 'allow is a boolean');
    if (body.option !== undefined && typeof body.option !== 'string')
      throw new Refusal('invalid', 'option is a string');
    if (body.path !== undefined && typeof body.path !== 'string')
      throw new Refusal('invalid', 'path is a string');
    if (body.text !== undefined && typeof body.text !== 'string')
      throw new Refusal('invalid', 'text is a string');
    const content = body.content;
    if (
      content !== undefined &&
      (typeof content !== 'object' || content === null || Array.isArray(content))
    )
      throw new Refusal('invalid', 'content is an object');
    const answered = await asks.answer(
      c.req.param('id'),
      {
        allow: body.allow,
        ...(typeof body.option === 'string' && { option: body.option }),
        ...(typeof body.path === 'string' && { path: body.path }),
        ...(typeof body.text === 'string' && { text: body.text }),
        ...(content !== undefined && { content: content as Record<string, unknown> }),
      },
      c.get('caller').principal,
    );
    if (!answered) throw new Refusal('not-found', 'no open ask with this id and option');
    return c.json({ answered: true });
  });

  app.post('/grants', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      principal?: unknown;
      right?: unknown;
      subject?: unknown;
      label?: unknown;
    };
    const principal = checkPrincipal(body.principal);
    if (typeof body.right !== 'string' || !RIGHTS.includes(body.right as Right))
      throw new Refusal('invalid', `right is one of ${RIGHTS.join(', ')}`);
    if (typeof body.subject !== 'string' || !body.subject.trim())
      throw new Refusal('invalid', 'subject is required');
    const right = body.right as Right;
    if (right === 'fs.read' || right === 'fs.write') {
      const refusal = await grants.fileRefusal(body.subject);
      if (refusal) throw new Refusal('refused', refusal);
    }
    const grant: Grant = {
      principal,
      right,
      subject: body.subject,
      label:
        typeof body.label === 'string' && body.label.trim()
          ? body.label.trim()
          : `${principalWords(principal)} ${right} ${body.subject}`,
      createdAt: new Date().toISOString(),
    };
    await asks.mint(grant, c.get('caller').principal);
    return c.json(grant, 201);
  });

  app.post('/grants/revoke', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      principal?: unknown;
      right?: unknown;
      subject?: unknown;
      session?: unknown;
    };
    const principal = checkPrincipal(body.principal);
    if (typeof body.right !== 'string' || typeof body.subject !== 'string')
      throw new Refusal('invalid', 'right and subject are required');
    const removed = await grants.revoke({
      principal,
      right: body.right as Right,
      subject: body.subject,
      ...(typeof body.session === 'string' && { session: body.session }),
    });
    if (!removed) throw new Refusal('not-found', 'no such grant');
    await authority.append(c.get('caller').principal, { type: 'grant.revoked', grant: removed });
    bus.emit({ type: 'grant.changed' });
    return c.json({ revoked: true });
  });

  app.get('/levels', (c) => c.json(state()));

  app.put('/levels', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { app?: unknown; level?: unknown };
    if (body.app !== undefined && (typeof body.app !== 'string' || !body.app))
      throw new Refusal('invalid', 'app is a string');
    if (body.level !== null && !isPermissionLevel(body.level))
      throw new Refusal('invalid', 'level is manual, auto, skip, bypass, or null for an app');
    const appId = typeof body.app === 'string' ? body.app : undefined;
    const level = body.level as Parameters<LevelStore['set']>[1];
    if (appId !== undefined && level !== null) {
      const manifest = catalogue.manifest(appId);
      if (!manifest) throw new Refusal('not-found', `no app "${appId}"`);
      if (!manifest.agent)
        throw new Refusal('refused', `${manifest.name} has no agent, so it has no level`);
    }
    await levels.set(appId, level);
    await authority.append(c.get('caller').principal, {
      type: 'level.set',
      ...(appId && { app: appId }),
      level,
      label: level === null ? 'Follow the global level' : PERMISSION_LEVEL_LABELS[level],
    });
    bus.emit({ type: 'level.changed' });
    return c.json(state());
  });

  app.post('/sandbox/setup', async (c) => {
    const outcome = await setupWindowsSandbox();
    return c.json(outcome);
  });

  return app;
}
