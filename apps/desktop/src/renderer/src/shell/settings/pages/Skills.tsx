/**
 * Every skill this machine holds: the data root's own folder and each
 * enabled app's, one row per copy found, and a note for each name two
 * folders claim saying which copy discovery kept. A skill's own page
 * carries what the index knows about it — a body is the model's to read
 * through a handle, and no surface is given one.
 */
import { useEffect, useState } from 'react';
import { ChevronRightGlyph, InfoRow, SettingsSection, SettingsTitle } from '@hearthscale/ui';
import { listAllSkills, type SkillClash, type SkillIndex, type SkillRow } from '../../../api.ts';

/** The folder a copy came from, in the words a collision names it by. */
const owner = (s: SkillRow) => s.app ?? 'user';

const foundIn = (s: SkillRow) =>
  s.source === 'app' ? `the ${s.app} app's folder` : 'your own skills folder';

const alsoDeclared = (c: SkillClash) => `also declared by ${c.dropped.join(', ')}`;
const inUse = (c: SkillClash) => `${c.kept} holds the copy in use`;

export function SkillsPage({
  openName,
  onOpen,
}: {
  /** The skill whose own page shows; null for the list. */
  openName: string | null;
  onOpen: (name: string | null) => void;
}) {
  const [index, setIndex] = useState<SkillIndex>({ skills: [], collisions: [] });
  useEffect(() => {
    void listAllSkills()
      .then(setIndex)
      .catch(() => {});
  }, []);

  const clashOf = (name: string) => index.collisions.find((c) => c.name === name) ?? null;

  if (openName && index.skills.length === 0) return null;
  const clash = openName ? clashOf(openName) : null;
  const open =
    index.skills.find((s) => s.name === openName && (!clash || owner(s) === clash.kept)) ?? null;
  if (open) {
    return (
      <>
        <SettingsTitle title={open.name} />
        {open.description && (
          <p style={{ fontSize: 'var(--fs-row)', color: 'var(--mut)', margin: '0 0 4px' }}>
            {open.description}
          </p>
        )}
        <SettingsSection first>Information</SettingsSection>
        <InfoRow title="Found in" value={foundIn(open)} />
        {clash && <InfoRow title="Claimed twice" sub={alsoDeclared(clash)} value={inUse(clash)} />}
      </>
    );
  }

  return (
    <>
      <SettingsTitle title="Skills" />
      {index.skills.length === 0 && (
        <p style={{ fontSize: 'var(--fs-row)', color: 'var(--mut)' }}>
          Nothing in your skills folder, and no app ships one.
        </p>
      )}
      {index.skills.map((s) => (
        <div
          key={`${owner(s)}/${s.name}`}
          className="hs-hovbox"
          data-row={`sk-${s.name}`}
          onClick={() => onOpen(s.name)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '11px 8px',
            margin: '0 -8px',
            borderRadius: 'var(--r-row)',
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span
              style={{
                fontSize: 'var(--fs-md)',
                fontWeight: 'var(--fw-strong)',
                color: 'var(--text)',
              }}
            >
              {s.name}
            </span>
            <span
              style={{
                fontSize: 'var(--fs-sm)',
                color: 'var(--mut)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {s.description}
            </span>
          </span>
          <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)', flex: 'none' }}>
            {owner(s)}
          </span>
          <ChevronRightGlyph size={12} style={{ color: 'var(--dim)' }} />
        </div>
      ))}
      {index.collisions.length > 0 && (
        <>
          <SettingsSection>Names claimed twice</SettingsSection>
          {index.collisions.map((c) => (
            <InfoRow key={c.name} title={c.name} sub={alsoDeclared(c)} value={inUse(c)} />
          ))}
        </>
      )}
    </>
  );
}
