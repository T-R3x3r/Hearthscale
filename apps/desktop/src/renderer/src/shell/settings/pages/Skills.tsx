/**
 * Every skill this machine holds: the data root's own folder and each
 * enabled app's, one row per copy found, and a note for each name two
 * folders claim saying which copy the index carries.
 */
import { useContext, useEffect, useState } from 'react';
import type { SkillCollision, SkillIndex, SkillRow } from '@hearthscale/contract';
import { InfoRow, SettingsCard, SettingsSection } from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { PlatformEvents } from '../../../events.ts';

/** The folder a copy came from, in the words a collision names it by. */
const owner = (s: SkillRow) => s.app ?? 'user';

const foundIn = (s: SkillRow) =>
  s.source === 'app' ? `the ${s.app} app's folder` : 'your own skills folder';

const alsoDeclared = (c: SkillCollision) => `also declared by ${c.dropped.join(', ')}`;
const inUse = (c: SkillCollision) => `${c.kept} holds the copy in use`;

export function SkillsPage() {
  const subscribe = useContext(PlatformEvents);
  const [index, setIndex] = useState<SkillIndex>({ skills: [], collisions: [] });
  const load = () =>
    client.skills
      .list()
      .then(setIndex)
      .catch(() => {});
  useEffect(() => {
    void load();
  }, []);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'app.changed') void load();
      }),
    [subscribe],
  );

  return (
    <>
      <SettingsSection first>Skills</SettingsSection>
      <SettingsCard>
        {index.skills.length === 0 && (
          <span className="hs-setrow hs-settings-note" data-row="skills-list">
            Nothing in your skills folder, and no app ships one.
          </span>
        )}
        {index.skills.map((s, i) => (
          <InfoRow
            key={`${owner(s)}/${s.name}`}
            {...(i === 0 && { id: 'skills-list' })}
            title={s.name}
            sub={`${s.description} — found in ${foundIn(s)}`}
            value={owner(s)}
          />
        ))}
      </SettingsCard>
      {index.collisions.length > 0 && (
        <>
          <SettingsSection>Names claimed twice</SettingsSection>
          <SettingsCard>
            {index.collisions.map((c) => (
              <InfoRow key={c.name} title={c.name} sub={alsoDeclared(c)} value={inUse(c)} />
            ))}
          </SettingsCard>
        </>
      )}
    </>
  );
}
