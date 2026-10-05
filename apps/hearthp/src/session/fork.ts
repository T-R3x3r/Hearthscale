/**
 * A fork: a new session of the same app, agent and project that starts
 * with a copy of one path of the source, root to the chosen entry, with
 * fresh entry ids. It shows the source's title until its own first
 * exchange names it, and carries the chosen card, the folders and files
 * attached to the source, the descriptions of the source's pictures, the
 * calls the copied agent messages propose with the calls made under them,
 * the fold and clearing watermark when they point into the path, and a
 * reference to every asset the copied entries name. The copied turns have
 * no `turn.started` of their own. The source is never touched.
 */
import { readFile } from 'node:fs/promises';
import type { Entry, PrincipalRef } from '@hearthscale/contract';
import type { AssetStore } from './assets.ts';
import { pathTo, type Draft, type Envelope, type SessionStore } from './store/store.ts';

export interface ForkDeps {
  store: SessionStore;
  assets: AssetStore;
}

/** Every asset id the entry's content names. */
function assetsOf(entry: Entry): { asset: string; name?: string }[] {
  const out: { asset: string; name?: string }[] = [];
  const parts =
    entry.type === 'user.message'
      ? entry.parts.map((p) => (p.kind === 'context' ? p.content : p))
      : entry.type === 'tool.result'
        ? entry.content
        : [];
  for (const part of parts) {
    if (part.kind === 'asset')
      out.push({ asset: part.asset, ...(part.name && { name: part.name }) });
  }
  return out;
}

export async function forkSession(
  deps: ForkDeps,
  id: string,
  leaf: string | null,
  by: PrincipalRef,
): Promise<string> {
  const { store, assets } = deps;
  const state = await store.open(id);
  if (!state) throw new Error(`no session ${id}`);
  const leafId = leaf ?? state.leaf;
  if (leafId && !state.byId.has(leafId)) throw new Error(`no entry ${leafId} in this session`);
  const summary = store.summary(id)!;
  const origin = 'user' as const;
  const forked = await store.create({
    app: state.created.app,
    appVersion: state.created.appVersion,
    agent: state.created.agent,
    ...(summary.project && { project: summary.project }),
    forkedFrom: { session: id, leaf: leafId ?? '' },
    by,
    origin,
  });
  if (state.model) {
    await store.append(forked, { type: 'session.settings', model: state.model }, { by, origin });
  }
  if (state.roots.length > 0) {
    await store.append(forked, { type: 'session.roots', attached: state.roots }, { by, origin });
  }
  const path = pathTo(state, leafId);
  const onPath = new Set(path.map((e) => e.id));
  const strip = (entry: Entry): Omit<Entry, Envelope> => {
    const { seq: _s, id: _i, at: _a, session: _n, by: _b, origin: _o, ...rest } = entry;
    return rest;
  };
  for (const described of state.descriptions.values()) {
    await store.append(forked, strip(described) as Draft, {
      by: described.by,
      origin: described.origin,
    });
  }
  const prepared = new Map<string, Entry>();
  const under = new Map<string, Extract<Entry, { type: 'call.prepared' }>[]>();
  const nestedResults = new Map<string, Entry>();
  for (const e of state.entries) {
    if (e.type === 'call.prepared') {
      prepared.set(e.callId, e);
      if (e.under !== undefined) under.set(e.under, [...(under.get(e.under) ?? []), e]);
    }
    if (e.type === 'tool.result' && e.under !== undefined) nestedResults.set(e.callId, e);
  }
  const ids = new Map<string, string>();
  const named = new Map<string, string | undefined>();
  const copy = async (entry: Entry): Promise<void> => {
    await store.append(forked, strip(entry) as Draft, { by: entry.by, origin: entry.origin });
    for (const { asset, name } of assetsOf(entry)) if (!named.has(asset)) named.set(asset, name);
  };
  // A call made under a copied call comes with its result; one the source
  // holds no result for stays out, because nothing in the fork settles it.
  const copyUnder = async (callId: string): Promise<void> => {
    for (const call of under.get(callId) ?? []) {
      const result = nestedResults.get(call.callId);
      if (!result) continue;
      await copy(call);
      await copy(result);
      await copyUnder(call.callId);
    }
  };
  for (const entry of path) {
    const draft = strip(entry) as Draft & { parent: string | null };
    const parent = (entry as Entry & { parent: string | null }).parent;
    draft.parent = parent === null ? null : (ids.get(parent) ?? null);
    const fresh = await store.append(forked, draft, { by: entry.by, origin: entry.origin });
    ids.set(entry.id, fresh.id);
    for (const { asset, name } of assetsOf(entry)) if (!named.has(asset)) named.set(asset, name);
    if (entry.type !== 'agent.message') continue;
    // A call keeps its id, so its copy still names the proposal and result.
    for (const { id: callId } of entry.toolCalls ?? []) {
      const call = prepared.get(callId);
      if (!call) continue;
      await copy(call);
      await copyUnder(callId);
    }
  }
  if (state.fold && onPath.has(state.fold.tailStart)) {
    const draft = strip(state.fold) as Extract<Draft, { type: 'compaction.folded' }>;
    draft.tailStart = ids.get(state.fold.tailStart)!;
    draft.kept = state.fold.kept.map((k) => ids.get(k)).filter((k): k is string => !!k);
    await store.append(forked, draft, { by: state.fold.by, origin: state.fold.origin });
  }
  if (state.cleared && onPath.has(state.cleared.watermark)) {
    const draft = strip(state.cleared) as Extract<Draft, { type: 'compaction.cleared' }>;
    draft.watermark = ids.get(state.cleared.watermark)!;
    await store.append(forked, draft, { by: state.cleared.by, origin: state.cleared.origin });
  }
  for (const [asset, name] of named) {
    const held = assets.get(asset);
    if (!held || !assets.held(asset, { kind: 'session', id })) continue;
    await assets.publish(
      await readFile(assets.path(asset)),
      held.mediaType,
      { kind: 'session', id: forked },
      name,
    );
  }
  return forked;
}
