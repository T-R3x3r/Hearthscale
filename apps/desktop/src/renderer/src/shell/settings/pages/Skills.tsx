/**
 * Every skill this machine holds: the data root's own folder and each
 * enabled app's, one row per skill, and a note for each name two folders
 * claim saying which copy the index carries; and one skill's own page
 * with its switch, its facts and its text. Which page shows is the
 * caller's, so the breadcrumb can name it.
 */
import { useCallback, useEffect, useState } from 'react';
import type { AppRecord, SkillCollision, SkillDetail, SkillIndex } from '@hearthscale/contract';
import {
  FactRow,
  InfoRow,
  LinkRow,
  Markdown,
  Mono,
  SettingsCard,
  SettingsHeader,
  SettingsNote,
  SettingsSection,
  ToggleRow,
  UiIcon,
} from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { usePlatformEvent } from '../../../events.ts';
import { settingChanged } from '../../telemetry.ts';
import { problemWords } from '../../words.ts';

/** The text of a `SKILL.md` after its leading `---` block, whose name and
 *  description the page shows as facts. */
const bodyOf = (text: string) => text.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---[^\n]*\n?/, '');

export function SkillsPage({
  apps,
  open,
  onOpen,
}: {
  apps: AppRecord[];
  /** The skill whose own page shows, by its owner (an app id or `user`)
   *  and its name; null for the list. */
  open: { owner: string; name: string } | null;
  onOpen: (owner: string, name: string) => void;
}) {
  const [index, setIndex] = useState<SkillIndex | null>(null);
  const [detail, setDetail] = useState<SkillDetail | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    void client.skills
      .list()
      .then(setIndex)
      .catch((e: unknown) => setNotice(problemWords(e)));
  }, []);
  useEffect(load, [load]);
  usePlatformEvent(['app.changed'], load);
  const owner = open?.owner ?? null;
  const name = open?.name ?? null;
  useEffect(() => {
    setDetail(null);
    setNotice(null);
    if (owner === null || name === null) return;
    void client.skills
      .get(owner, name)
      .then(setDetail)
      .catch((e: unknown) => setNotice(problemWords(e)));
  }, [owner, name]);

  /** An owner in words: the app's name, or the person's own folder. */
  const appName = (id: string) => apps.find((a) => a.id === id)?.manifest.name ?? id;
  const ownerWords = (id: string) => (id === 'user' ? 'your skills folder' : appName(id));
  const inUse = (c: SkillCollision) =>
    c.kept === 'user' ? 'Your copy is in use' : `${appName(c.kept)}'s copy is in use`;
  const alsoIn = (c: SkillCollision) => `Also in ${c.dropped.map(ownerWords).join(', ')}`;

  const noticeLine = notice && <SettingsNote tone="bad">{notice}</SettingsNote>;

  if (open) {
    if (!detail) return noticeLine || null;
    const skill = detail.skill;
    const from = skill.app ?? 'user';
    const clash = index?.collisions.find((c) => c.name === skill.name && c.kept === from);
    const flip = () => {
      setNotice(null);
      void client.skills
        .setEnabled(from, skill.name, !skill.enabled)
        .then(() => {
          settingChanged({ setting: 'skill', value: !skill.enabled });
          return client.skills.get(from, skill.name);
        })
        .then((next) => {
          setDetail(next);
          load();
        })
        .catch((e: unknown) => setNotice(problemWords(e)));
    };
    return (
      <>
        <SettingsHeader
          plate={
            <span className="hs-settings-plate">
              <UiIcon name="skills" size={34} />
            </span>
          }
          name={skill.title}
          sub={`From ${ownerWords(from)}`}
        />
        {noticeLine}
        <SettingsCard>
          <ToggleRow
            id="skill-switch"
            title="Use this skill"
            help="While it is off, the skill stays in its folder and in the list."
            sub={
              skill.enabled
                ? `On: ${skill.app ? `${appName(skill.app)}'s agent` : "every app's agent"} can follow it, and the composer offers it after /.`
                : 'Off: no agent follows it, and the composer does not offer it.'
            }
            on={skill.enabled}
            onFlip={flip}
          />
        </SettingsCard>

        <SettingsSection>Information</SettingsSection>
        <SettingsCard>
          <FactRow label="What it does" value={skill.description} />
          <FactRow label="Folder" value={<Mono>{skill.path}</Mono>} />
          {clash && <FactRow label="Claimed twice" value={`${inUse(clash)}. ${alsoIn(clash)}.`} />}
        </SettingsCard>

        <SettingsSection>Instructions</SettingsSection>
        <SettingsCard>
          <div className="hs-setrow hs-skill-text">
            <Markdown
              links={{
                open: (href) => void window.hearthscale.openExternal(href),
                file: () => null,
              }}
            >
              {bodyOf(detail.text)}
            </Markdown>
          </div>
        </SettingsCard>
      </>
    );
  }

  if (!index) return noticeLine || null;
  return (
    <>
      <SettingsSection first>Skills</SettingsSection>
      {noticeLine}
      <SettingsCard>
        {index.skills.length === 0 && (
          <SettingsNote id="skills-list">
            Nothing in your skills folder, and no app ships one.
          </SettingsNote>
        )}
        {index.skills.map((s, i) => {
          const from = s.app ?? 'user';
          const by = s.app ? appName(s.app) : 'Yours';
          return (
            <LinkRow
              key={`${from}/${s.name}`}
              {...(i === 0 && { id: 'skills-list' })}
              title={s.title}
              sub={s.description}
              value={s.enabled ? by : `${by}, off`}
              onOpen={() => onOpen(from, s.name)}
            />
          );
        })}
      </SettingsCard>
      {index.collisions.length > 0 && (
        <>
          <SettingsSection>Names claimed twice</SettingsSection>
          <SettingsCard>
            {index.collisions.map((c) => (
              <InfoRow
                key={c.name}
                title={index.skills.find((s) => s.name === c.name)?.title ?? c.name}
                sub={alsoIn(c)}
                value={inUse(c)}
              />
            ))}
          </SettingsCard>
        </>
      )}
    </>
  );
}
