/**
 * The transcript's rows, folded from a session's entries: a prompt, a
 * reply with what its turn ended on, and one row per tool call with its
 * result and the decision that let it run or refused it. Only the leaf
 * path is drawn; the whole log answers which prompts share a parent, for
 * the branch pager, and holds the decisions and cards, which are not tree
 * entries.
 */
import type {
  Content,
  AgentStop,
  DecisionBy,
  Entry,
  ToolOutcome,
  Usage,
} from '@hearthscale/contract';

/** An attachment as a row carries it. */
export interface RowAsset {
  asset: string;
  name?: string;
  mediaType: string;
  /** For a picture: what the model read in place of it, or why nothing. */
  description?: { model: string | null; text: string | null; gap?: string };
}

/** Why a picture has no description, in words. */
function gapWords(reason: string | undefined): string {
  switch (reason) {
    case 'over_budget':
      return 'not described: it did not fit the model’s window';
    case 'vision_model_absent':
      return 'not described: this computer has no vision model';
    default:
      return 'not described: the vision model failed';
  }
}

export interface UserRow {
  kind: 'user';
  id: string;
  parent: string | null;
  at: string;
  text: string;
  attachments: RowAsset[];
  /** A pinned message survives every fold. */
  pinned: boolean;
}

export interface AgentRow {
  kind: 'agent';
  id: string;
  parent: string | null;
  turn: string;
  at: string;
  text: string;
  reasoning: string;
  stop: AgentStop;
  error?: string;
  usage?: Usage;
  model: string;
  /** From the prompt to this reply, in milliseconds; on the final reply
   *  of a turn only. */
  workedMs?: number;
}

export interface ToolRow {
  kind: 'tool';
  /** The call id. */
  id: string;
  turn: string;
  at: string;
  name: string;
  /** JSON-encoded, as the model emitted them. */
  arguments: string;
  result?: {
    text: string;
    /** The parts as the call answered them, for a view. */
    content: Content[];
    isError: boolean;
    outcome: ToolOutcome;
    assets: RowAsset[];
    /** The provider's view that renders the result, with the provider. */
    view?: { app: string; id: string };
    /** Compaction cleared this output from the model's view. */
    cleared?: true;
  };
  decision?: { decision: 'run' | 'refused'; decidedBy: DecisionBy; reason?: string };
  /** A card is open for this call. */
  waiting: boolean;
  /** The call's turn has ended. */
  settled: boolean;
}

/** A fold: earlier messages were summarised to fit the window. */
export interface FoldRow {
  kind: 'fold';
  id: string;
  at: string;
  summary: string;
  model: string;
  provider: string;
  location: 'local' | 'lan' | 'cloud';
  tokensBefore: number;
  tokensAfter: number;
}

export interface FoldFailedRow {
  kind: 'fold-failed';
  id: string;
  at: string;
  reason: string;
  model: string;
}

export type Row = UserRow | AgentRow | ToolRow | FoldRow | FoldFailedRow;

/** Tier 1 of compaction, as the daemon applies it to the model's view:
 *  results at or before the watermark, outside the newest rounds and
 *  longer than the floor, are one-line placeholders. */
const CLEAR_CHARS = 1_000;

function clearedResults(
  path: Entry[],
  cleared: Extract<Entry, { type: 'compaction.cleared' }> | null,
): Set<string> {
  const out = new Set<string>();
  if (!cleared) return out;
  const watermark = path.find((e) => e.id === cleared.watermark)?.seq ?? Number.MAX_SAFE_INTEGER;
  const totalRounds = path.filter((e) => e.type === 'agent.message').length;
  const keepFrom = Math.max(0, totalRounds - cleared.rounds);
  let round = 0;
  for (const entry of path) {
    if (entry.type === 'agent.message') round += 1;
    if (entry.type !== 'tool.result' || entry.seq > watermark || round >= keepFrom) continue;
    if (resultText(entry).length > CLEAR_CHARS) out.add(entry.callId);
  }
  return out;
}

/** The text of a prompt: its text parts, one per line. */
export function promptText(entry: Extract<Entry, { type: 'user.message' }>): string {
  return entry.parts.flatMap((p) => (p.kind === 'text' ? [p.text] : [])).join('\n');
}

/** A result's text as the transcript shows it. */
function resultText(entry: Extract<Entry, { type: 'tool.result' }>): string {
  return entry.content
    .map((part) => {
      switch (part.kind) {
        case 'text':
          return part.text;
        case 'asset':
          return `[${part.name ?? part.mediaType} kept as an asset]`;
        case 'json':
          return JSON.stringify(part.json, null, 2);
        case 'resource_link':
          return part.name ? `${part.name} (${part.uri})` : part.uri;
      }
    })
    .join('\n');
}

/** The leaf path as rows. A reply that carried nothing and ended cleanly
 *  is left out; one that ended on a refusal, an error, a cancel or an
 *  interruption is kept, because the ending is what the row says. */
export function rowsOf(path: Entry[], all: Entry[]): Row[] {
  const rows: Row[] = [];
  const results = new Map<string, Extract<Entry, { type: 'tool.result' }>>();
  for (const entry of path) if (entry.type === 'tool.result') results.set(entry.callId, entry);
  const decisions = new Map<string, Extract<Entry, { type: 'consent.decision' }>>();
  const openAsks = new Map<string, string>();
  for (const entry of all) {
    if (entry.type === 'consent.decision') decisions.set(entry.callId, entry);
    if (entry.type === 'ask.opened' && entry.ask.callId)
      openAsks.set(entry.ask.id, entry.ask.callId);
    if (entry.type === 'ask.closed') openAsks.delete(entry.ask);
  }
  const waiting = new Set(openAsks.values());
  const finished = new Set(all.flatMap((e) => (e.type === 'turn.finished' ? [e.turn] : [])));
  const described = new Map<string, Extract<Entry, { type: 'asset.described' }>>();
  for (const entry of all) if (entry.type === 'asset.described') described.set(entry.asset, entry);
  const pins = new Set<string>();
  let cleared: Extract<Entry, { type: 'compaction.cleared' }> | null = null;
  for (const entry of all) {
    if (entry.type === 'pin.set') pins.add(entry.entry);
    if (entry.type === 'pin.cleared') pins.delete(entry.entry);
    if (entry.type === 'compaction.cleared') cleared = entry;
  }
  const clearedCalls = clearedResults(path, cleared);
  // A fold or a failed fold is a card where the transcript stood when it
  // was written: after the last entry of the path before it.
  const cards = all
    .filter((e) => e.type === 'compaction.folded' || e.type === 'compaction.failed')
    .sort((a, b) => a.seq - b.seq);
  const cardRow = (entry: Entry): Row | null => {
    if (entry.type === 'compaction.folded') {
      return {
        kind: 'fold',
        id: entry.id,
        at: entry.at,
        summary: entry.summary,
        model: entry.model,
        provider: entry.provider,
        location: entry.location,
        tokensBefore: entry.tokensBefore,
        tokensAfter: entry.tokensAfter,
      };
    }
    if (entry.type === 'compaction.failed') {
      return {
        kind: 'fold-failed',
        id: entry.id,
        at: entry.at,
        reason: entry.reason,
        model: entry.model,
      };
    }
    return null;
  };
  let nextCard = 0;
  const placeCards = (beforeSeq: number) => {
    while (nextCard < cards.length && cards[nextCard]!.seq < beforeSeq) {
      const row = cardRow(cards[nextCard]!);
      if (row) rows.push(row);
      nextCard += 1;
    }
  };
  let promptAt: string | null = null;
  for (const entry of path) {
    placeCards(entry.seq);
    if (entry.type === 'user.message') {
      promptAt = entry.at;
      rows.push({
        kind: 'user',
        id: entry.id,
        parent: entry.parent,
        at: entry.at,
        pinned: pins.has(entry.id),
        text: promptText(entry),
        attachments: entry.parts.flatMap((p) => {
          if (p.kind !== 'asset') return [];
          const d = described.get(p.asset);
          return [
            {
              asset: p.asset,
              name: p.name,
              mediaType: p.mediaType,
              ...(d && {
                description: {
                  model: d.model,
                  text: d.text ?? null,
                  ...(d.text === undefined && { gap: gapWords(d.reason) }),
                },
              }),
            },
          ];
        }),
      });
      continue;
    }
    if (entry.type !== 'agent.message') continue;
    const text = entry.parts
      .filter((p) => p.kind === 'text')
      .map((p) => p.text)
      .join('');
    const reasoning = entry.parts
      .filter((p) => p.kind === 'reasoning')
      .map((p) => p.text)
      .join('');
    const calls = entry.toolCalls ?? [];
    const final = calls.length === 0;
    if (text || reasoning || (final && entry.stop !== 'end_turn')) {
      rows.push({
        kind: 'agent',
        id: entry.id,
        parent: entry.parent,
        turn: entry.turn,
        at: entry.at,
        text,
        reasoning,
        stop: entry.stop,
        ...(entry.error && { error: entry.error }),
        ...(entry.usage && { usage: entry.usage }),
        model: entry.model,
        ...(final &&
          promptAt && { workedMs: Math.max(0, Date.parse(entry.at) - Date.parse(promptAt)) }),
      });
    }
    if (final) promptAt = null;
    for (const call of calls) {
      const result = results.get(call.id);
      const decision = decisions.get(call.id);
      rows.push({
        kind: 'tool',
        id: call.id,
        turn: entry.turn,
        at: result?.at ?? entry.at,
        name: call.name,
        arguments: call.arguments,
        ...(result && {
          result: {
            text: clearedCalls.has(call.id)
              ? `[tool output cleared: ${resultText(result).length} chars; the model no longer sees it]`
              : resultText(result),
            content: result.content,
            isError: result.isError,
            outcome: result.outcome,
            ...(result.view && { view: result.view }),
            ...(clearedCalls.has(call.id) && { cleared: true as const }),
            assets: result.content.flatMap((c) =>
              c.kind === 'asset'
                ? [{ asset: c.asset, ...(c.name && { name: c.name }), mediaType: c.mediaType }]
                : [],
            ),
          },
        }),
        ...(decision && {
          decision: {
            decision: decision.decision,
            decidedBy: decision.decidedBy,
            ...(decision.reason && { reason: decision.reason }),
          },
        }),
        waiting: !result && waiting.has(call.id),
        settled: finished.has(entry.turn),
      });
    }
  }
  placeCards(Number.MAX_SAFE_INTEGER);
  return rows;
}

const isTree = (e: Entry): e is Entry & { parent: string | null } => 'parent' in e;

/** The prompts that share a parent with one prompt, oldest first: the
 *  branches the pager steps through. */
export function siblingsOf(tree: Entry[], id: string): Entry[] {
  const me = tree.find((e) => e.id === id);
  if (!me || !isTree(me)) return [];
  return tree
    .filter((e) => e.type === 'user.message' && e.parent === me.parent)
    .sort((a, b) => a.at.localeCompare(b.at));
}

/** The newest leaf under an entry: where a branch switch lands. */
export function newestLeafUnder(tree: Entry[], id: string): string {
  let cursor = id;
  for (;;) {
    const children = tree
      .filter((e) => isTree(e) && e.parent === cursor)
      .sort((a, b) => a.at.localeCompare(b.at));
    const last = children.at(-1);
    if (!last) return cursor;
    cursor = last.id;
  }
}

/** The branch tip a path holds: its last tree entry. */
export function leafOf(path: Entry[]): string | null {
  for (let i = path.length - 1; i >= 0; i--) {
    const entry = path[i]!;
    if (isTree(entry)) return entry.id;
  }
  return null;
}

/** The turn a loaded path holds open, and the text its last streamed
 *  part kept, for a session opened while its turn runs. */
export function openTurnOf(
  all: Entry[],
): { turn: string; text: string; reasoning: string; since: string } | null {
  let open: { turn: string; since: string } | null = null;
  let text = '';
  for (const entry of all) {
    if (entry.type === 'turn.started') open = { turn: entry.turn, since: entry.at };
    if (entry.type === 'turn.finished' && open?.turn === entry.turn) open = null;
    if (entry.type === 'agent.part' && open && entry.turn === open.turn) text = entry.text;
    if (entry.type === 'agent.message' && open && entry.turn === open.turn) text = '';
  }
  return open ? { ...open, text, reasoning: '' } : null;
}
