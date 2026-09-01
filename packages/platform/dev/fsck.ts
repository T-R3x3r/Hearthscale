/**
 * fsck for the session log (`docs/PLATFORM.md` §5.8): parses every line of
 * every log, checks `seq` monotonicity and uniqueness, that every
 * `parentId` resolves, that every `assistant.toolCalls` id has a
 * `tool_result`, that every named artifact exists, and compares each index
 * row with its file. Read-only: it repairs nothing and modifies nothing.
 * It becomes `hearthscale fsck` when the CLI lands (Slice 6).
 *
 * Run from the package: pnpm fsck   (HEARTHSCALE_DATA_ROOT overrides the root)
 */
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { platformDataRoot } from '../src/paths.ts';

const root = platformDataRoot();
const sessionsDir = join(root, 'sessions');
const problems: string[] = [];
const flag = (s: string) => problems.push(s);

interface Line {
  type?: string;
  id?: string;
  seq?: number;
  parentId?: string | null;
  toolCalls?: { id: string; name: string }[];
  callId?: string;
  files?: string[];
  spill?: string;
  leaf?: string;
  v?: number;
}

const TREE = new Set([
  'user',
  'assistant',
  'consent',
  'tool_result',
  'compaction',
  'app',
  'repair',
]);

const globalSeqs = new Map<number, string>();
let maxSeq = 0;
let sessionCount = 0;

const indexRows = new Map<string, { bytes: number; entries: number; leaf: string | null }>();
try {
  const db = new DatabaseSync(join(root, 'index.db'), { readOnly: true });
  for (const row of db.prepare('SELECT id, bytes, entries, leaf FROM session').all() as {
    id: string;
    bytes: number;
    entries: number;
    leaf: string | null;
  }[]) {
    indexRows.set(row.id, { bytes: row.bytes, entries: row.entries, leaf: row.leaf });
  }
  db.close();
} catch (e) {
  flag(`index.db unreadable: ${e instanceof Error ? e.message : e}`);
}

const dirs = existsSync(sessionsDir)
  ? (await readdir(sessionsDir, { withFileTypes: true })).filter((d) => d.isDirectory())
  : [];

for (const dir of dirs) {
  const id = dir.name;
  sessionCount++;
  const file = join(sessionsDir, id, 'session.jsonl');
  let raw: Buffer;
  try {
    raw = await readFile(file);
  } catch {
    flag(`${id}: session.jsonl missing`);
    continue;
  }

  const text = raw.toString('utf8');
  if (text.length > 0 && !text.endsWith('\n')) flag(`${id}: torn tail (no closing newline)`);
  const lines = text.split('\n').filter((l) => l.length > 0);
  if (lines.length === 0) {
    flag(`${id}: empty file`);
    continue;
  }

  let header: Line;
  try {
    header = JSON.parse(lines[0]) as Line;
  } catch {
    flag(`${id}: header does not parse`);
    continue;
  }
  if (header.type !== 'session') flag(`${id}: first line is not a session header`);
  if (header.v !== 1) flag(`${id}: header v${header.v}, expected 1`);

  const ids = new Set<string>();
  const entries: Line[] = [];
  let lastSeq = 0;
  for (let i = 1; i < lines.length; i++) {
    let entry: Line;
    try {
      entry = JSON.parse(lines[i]) as Line;
    } catch {
      flag(`${id}: line ${i + 1} does not parse`);
      continue;
    }
    if (typeof entry.id !== 'string' || typeof entry.seq !== 'number') {
      flag(`${id}: line ${i + 1} lacks id or seq`);
      continue;
    }
    if (entry.seq <= lastSeq) flag(`${id}: seq ${entry.seq} at line ${i + 1} does not increase`);
    lastSeq = Math.max(lastSeq, entry.seq);
    maxSeq = Math.max(maxSeq, entry.seq);
    const holder = globalSeqs.get(entry.seq);
    if (holder) flag(`${id}: seq ${entry.seq} reused (also in ${holder})`);
    globalSeqs.set(entry.seq, id);
    if (ids.has(entry.id)) flag(`${id}: entry id ${entry.id} reused`);
    ids.add(entry.id);
    entries.push(entry);
  }

  const results = new Set(entries.filter((e) => e.type === 'tool_result').map((e) => e.callId));
  let leaf: string | null = null;
  for (const entry of entries) {
    if (TREE.has(entry.type ?? '')) {
      if (entry.parentId != null && !ids.has(entry.parentId)) {
        flag(`${id}: entry ${entry.id} parent ${entry.parentId} does not resolve`);
      }
      leaf = entry.id!;
    }
    if (entry.type === 'leaf' && entry.leaf) leaf = entry.leaf;
    if (entry.type === 'assistant') {
      for (const call of entry.toolCalls ?? []) {
        if (!results.has(call.id)) {
          flag(`${id}: assistant ${entry.id} call ${call.id} (${call.name}) has no tool_result`);
        }
      }
    }
    if (entry.type === 'tool_result') {
      for (const name of [...(entry.files ?? []), ...(entry.spill ? [entry.spill] : [])]) {
        if (!existsSync(join(sessionsDir, id, 'files', name))) {
          flag(`${id}: artifact ${name} named by ${entry.id} is missing`);
        }
      }
    }
  }

  const row = indexRows.get(id);
  if (!row) {
    flag(`${id}: no index row`);
  } else {
    const size = (await stat(file)).size;
    if (row.bytes !== size) flag(`${id}: index bytes ${row.bytes} != file ${size}`);
    if (row.entries !== entries.length) {
      flag(`${id}: index entries ${row.entries} != file ${entries.length}`);
    }
    if (row.leaf !== leaf) flag(`${id}: index leaf ${row.leaf} != derived ${leaf}`);
    indexRows.delete(id);
  }
}

for (const orphan of indexRows.keys()) flag(`${orphan}: index row without a session folder`);

try {
  const ceiling = Number((await readFile(join(root, 'seq'), 'utf8')).trim()) || 0;
  if (maxSeq > ceiling)
    flag(`seq file ceiling ${ceiling} is below the highest entry seq ${maxSeq}`);
} catch {
  if (maxSeq > 0) flag('seq file missing while entries exist');
}

console.log(`fsck: ${sessionCount} sessions, ${globalSeqs.size} entries, root ${root}`);
if (problems.length === 0) {
  console.log('clean');
} else {
  for (const p of problems) console.log(`PROBLEM ${p}`);
  process.exitCode = 1;
}
