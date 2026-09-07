/**
 * The composer's typing menu. One component serves both triggers: `@`
 * lists files under the session's workspace, `/` the skills that
 * session's turn carries, and they share the ranking, the range
 * replacement and the keyboard. A folder is drawn for what it is and
 * stays inert — a mention names a file, and a folder reaches the agent
 * through "Attach external folder" instead.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DocGlyph, FolderGlyph, MItem } from '@hearthscale/ui';
import { findFiles, listSkills, type SkillRow } from '../api.ts';
import { mentionToken, replaceRange, type ComposerTrigger } from './composer-trigger.ts';

/** How many rows the walker is asked for, and the menu shows. */
const LIMIT = 50;

interface Row {
  key: string;
  label: string;
  sub?: string;
  icon?: ReactNode;
  /** The text this row writes over the trigger's range; a row without
   *  one is shown and does nothing. */
  apply?: string;
}

/** How well one string answers a query: exact, then prefix, then a hit
 *  at a word boundary, then a plain substring, then the letters in
 *  order. */
function tier(text: string, query: string): number {
  if (text === query) return 5;
  if (text.startsWith(query)) return 4;
  const at = text.indexOf(query);
  if (at === 0) return 4;
  if (at > 0) return /[-_/. ]/.test(text[at - 1]) ? 3 : 2;
  let from = 0;
  for (const letter of query) {
    const next = text.indexOf(letter, from);
    if (next < 0) return 0;
    from = next + 1;
  }
  return 1;
}

/** The skills a query names, best first. A match on the name always
 *  outranks a match on the description. */
function rankSkills(skills: SkillRow[], query: string): SkillRow[] {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return skills;
  return skills
    .map((skill) => {
      const named = tier(skill.name.toLowerCase(), wanted);
      return {
        skill,
        score: named > 0 ? named + 5 : tier(skill.description.toLowerCase(), wanted),
      };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.skill.name.localeCompare(b.skill.name))
    .map((s) => s.skill);
}

export function ComposerMenu({
  sessionId,
  trigger,
  draft,
  onApply,
  onDismiss,
}: {
  sessionId: string;
  trigger: ComposerTrigger;
  draft: string;
  /** Writes the draft the selection produced, and the caret offset the
   *  replacement ends at. */
  onApply: (draft: string, caret: number) => void;
  onDismiss: () => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [sel, setSel] = useState(0);
  const skills = useRef<SkillRow[] | null>(null);
  const selRow = useRef<HTMLDivElement | null>(null);

  const { kind, query, start, end } = trigger;
  useEffect(() => {
    let current = true;
    void (async () => {
      if (kind === 'file') {
        const answer = await findFiles(sessionId, query, LIMIT).catch(() => null);
        if (!current) return;
        setRows(
          (answer?.entries ?? []).map((entry) => ({
            key: entry.path,
            label: entry.path.slice(entry.path.lastIndexOf('/') + 1),
            sub: entry.path.includes('/') ? entry.path : undefined,
            icon: entry.dir ? <FolderGlyph size={13} /> : <DocGlyph size={13} />,
            ...(entry.dir ? {} : { apply: mentionToken(entry.path) }),
          })),
        );
        return;
      }
      // The skills a turn carries do not change while one is composed, so
      // the index is read once and the query ranks what it holds.
      skills.current ??= (await listSkills(sessionId).catch(() => null))?.skills ?? [];
      if (!current) return;
      setRows(
        rankSkills(skills.current, query).map((skill) => ({
          key: skill.name,
          label: skill.name,
          sub: skill.description,
          apply: `Use the ${skill.name} skill: `,
        })),
      );
    })();
    return () => {
      current = false;
    };
  }, [sessionId, kind, query]);

  // The first row a selection can apply to: a folder row is passed over.
  useEffect(() => {
    setSel(rows.findIndex((row) => row.apply));
  }, [rows]);
  useEffect(() => {
    selRow.current?.scrollIntoView({ block: 'nearest' });
  }, [sel, rows]);

  const pick = (row: Row) => {
    if (!row.apply) return;
    const next = replaceRange(draft, start, end, row.apply, draft.slice(start, end));
    if (next === null) return;
    onApply(next, start + row.apply.length);
  };

  // A menu with nothing in it draws nothing and takes no key: the arrows
  // and Enter belong to the textarea until there is a row to answer them.
  useEffect(() => {
    if (rows.length === 0) return;
    const step = (from: number, by: number): number => {
      for (let i = from + by; i >= 0 && i < rows.length; i += by) if (rows[i].apply) return i;
      return from;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
      else if (e.key === 'ArrowDown') setSel((at) => step(at, 1));
      else if (e.key === 'ArrowUp') setSel((at) => step(at, -1));
      else if (e.key === 'Enter' || e.key === 'Tab') {
        const row = rows[sel];
        if (!row?.apply) return;
        pick(row);
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  if (rows.length === 0) return null;
  return (
    <div style={{ position: 'absolute', left: 8, right: 8, bottom: '100%', paddingBottom: 6 }}>
      <div
        className="hs-menu hs-scroll"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          padding: 6,
          maxHeight: 260,
          overflow: 'hidden auto',
          background: 'var(--tipbg)',
          backdropFilter: 'var(--blur-surface)',
          WebkitBackdropFilter: 'var(--blur-surface)',
        }}
      >
        {rows.map((row, at) => (
          <div key={row.key} ref={at === sel ? selRow : undefined}>
            <MItem
              icon={row.icon}
              label={row.label}
              sub={row.sub}
              selected={at === sel}
              disabled={!row.apply}
              onClick={() => pick(row)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
