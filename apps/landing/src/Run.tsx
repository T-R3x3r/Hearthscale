import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, ChevronDownGlyph, Chip, Mark, ModelAvatar, type ChipTone } from '@hearthscale/ui';
import {
  fitFiles,
  graphicsGroup,
  modelFit,
  reportedModel,
  type MeasuredGraphics,
  type MeasuredSpeedsAnswer,
  type ModelFitKind,
  type ModelsRecommendAnswer,
  type OfferedModel,
} from '@hearthscale/contract';
import engineSet from '../../inference/engine-set.json';
import { api } from './api.ts';
import { LOCALES, fill, useLocale, type Messages } from './locales.ts';
import { useNear } from './near.ts';

/**
 * The models a computer can run: a form of its memory beside the models
 * recommended for it, what decides which models a computer runs, and the
 * chat models recommended for the usual graphics memory, each section under
 * prerendered words and filled in by the browser. A speed is the measured one
 * the api publishes for the model on that graphics, and the estimate of the
 * recommendation otherwise. Nothing here takes the site's reveal: a page
 * module can render again in place of its built HTML, which drops the marks
 * the reveal set on it.
 */

/** The runtimes of Hearthscale Server on Windows and Linux x64. */
const RUNTIMES = [
  ...new Set(
    engineSet.engines
      .filter(
        ({ platform, cpu }) => (platform === 'win32' || platform === 'linux') && cpu.arch === 'x64',
      )
      .map(({ engine }) => engine),
  ),
];

const GRAPHICS_GB = [4, 6, 8, 10, 12, 16, 20, 24, 32, 48, 64, 96];
const SYSTEM_GB = [8, 12, 16, 24, 32, 48, 64, 96, 128];

interface Computer {
  graphicsGb: number;
  systemGb: number;
}

/** The form's first answer: a typical computer. */
const TYPICAL: Computer = { graphicsGb: 8, systemGb: 16 };

/** The computer each section of chat models stands for, by its anchor. */
const SECTIONS: Record<keyof Messages['run']['sections'], Computer> = {
  '8-gb': { graphicsGb: 8, systemGb: 16 },
  '12-gb': { graphicsGb: 12, systemGb: 32 },
  '16-gb': { graphicsGb: 16, systemGb: 32 },
  '24-gb': { graphicsGb: 24, systemGb: 64 },
  'no-graphics-card': { graphicsGb: 0, systemGb: 16 },
};

const FIT_TONE: Record<Exclude<ModelFitKind, 'none'>, ChipTone> = {
  whole: 'ok',
  part: 'info',
  processor: 'neutral',
};

type Kind = keyof Messages['run']['kinds'];

/** The models recommended for a computer; null where the api gave none. */
async function recommended({ graphicsGb, systemGb }: Computer) {
  try {
    const { ok, data } = await api('/models/recommend', {
      systemMib: systemGb * 1024,
      graphicsMib: graphicsGb * 1024,
      sharedMemory: false,
      runtimes: RUNTIMES,
    });
    return ok ? (data as ModelsRecommendAnswer) : null;
  } catch {
    return null;
  }
}

/** The answer for a computer, read once `wanted`: undefined until the first
 *  arrives, null where it failed. The last answer stays while the next one
 *  loads, and `busy` says so. */
function useRecommended(computer: Computer, wanted: boolean) {
  const key = `${computer.graphicsGb}:${computer.systemGb}`;
  const [held, setHeld] = useState<{ key: string; answer: ModelsRecommendAnswer | null }>();
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    void recommended(computer).then((answer) => {
      if (current) setHeld({ key, answer });
    });
    return () => {
      current = false;
    };
  }, [key, wanted]);
  return { answer: held?.answer, busy: wanted && held?.key !== key };
}

/** The measured speeds, or null where the api has none to give. */
function useMeasured() {
  const [measured, setMeasured] = useState<MeasuredSpeedsAnswer | null>(null);
  useEffect(() => {
    void api('/models/measured').then(
      ({ ok, data }) => ok && setMeasured(data as MeasuredSpeedsAnswer),
      () => undefined,
    );
  }, []);
  return measured;
}

const sameGraphics = (a: MeasuredGraphics, b: MeasuredGraphics) =>
  JSON.stringify(a) === JSON.stringify(b);

/** A model's speed on a computer: the first measured one of `groups`, else
 *  the recommendation's estimate; none for a model with neither. */
function speedOf(
  model: OfferedModel,
  answer: ModelsRecommendAnswer,
  measured: MeasuredSpeedsAnswer | null,
  groups: MeasuredGraphics[],
): { tokens: number; computers?: number } | null {
  const name = reportedModel(model);
  for (const group of groups) {
    const found = measured?.speeds.find(
      (speed) =>
        speed.model === name &&
        speed.quantization === model.quantization &&
        sameGraphics(speed.graphics, group),
    );
    if (found) return { tokens: found.answerPerSecond, computers: found.computers };
  }
  const estimate = answer.estimatedSpeeds[model.id];
  return estimate === undefined ? null : { tokens: estimate };
}

function ModelRow({
  model,
  answer,
  computer,
  measured,
  groups,
}: {
  model: OfferedModel;
  answer: ModelsRecommendAnswer;
  computer: Computer;
  measured: MeasuredSpeedsAnswer | null;
  groups: MeasuredGraphics[];
}) {
  const { locale, m } = useLocale();
  const words = m.run;
  const lang = LOCALES[locale].lang;
  const fit = modelFit(
    {
      systemMib: computer.systemGb * 1024,
      graphicsMib: computer.graphicsGb * 1024,
      sharedMemory: false,
    },
    fitFiles(model.files),
    model.role,
  ).kind;
  const gigabytes = model.files.reduce((sum, file) => sum + file.sizeBytes, 0) / 1024 ** 3;
  const speed = speedOf(model, answer, measured, groups);
  const weights = model.files.find((file) => file.part === 'weights' || file.part === 'archive');
  const link = `hearthscale://model?${new URLSearchParams({
    repo: model.source.repo,
    ...(weights && { file: weights.path }),
  })}`;
  const facts = [
    model.quantization,
    fill(
      words.form.gigabytes,
      gigabytes.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    ).join(''),
  ].filter(Boolean);
  return (
    <li className="site-run-model">
      <ModelAvatar
        identity={
          model.identity ?? {
            publisher: model.source.repo.split('/')[0]!,
            repository: model.source.repo,
          }
        }
        size={36}
      />
      <span className="site-run-name">
        <strong>{model.name}</strong>
        <span>{facts.join(', ')}</span>
      </span>
      <span>
        {fit !== 'none' && (
          <Chip tone={FIT_TONE[fit]} title={words.fit[fit].tip}>
            {words.fit[fit].label}
          </Chip>
        )}
      </span>
      <span className="site-run-speed">
        {speed && (
          <>
            <strong>
              {fill(
                words.speed,
                speed.tokens.toLocaleString(lang, {
                  maximumFractionDigits: speed.tokens < 10 ? 1 : 0,
                }),
              )}
            </strong>
            <span>
              {speed.computers === undefined
                ? words.estimated
                : fill(words.measured, speed.computers.toLocaleString(lang))}
            </span>
          </>
        )}
      </span>
      <Button href={link} icon={<Mark width={16} height={12} />}>
        {words.open}
      </Button>
    </li>
  );
}

/** The recommended models of `kinds` for a computer, a list for each kind
 *  that has any. */
function Models({
  answer,
  kinds,
  computer,
  measured,
  groups,
}: {
  answer: ModelsRecommendAnswer | null | undefined;
  kinds: Kind[];
  computer: Computer;
  measured: MeasuredSpeedsAnswer | null;
  groups: MeasuredGraphics[];
}) {
  const { m } = useLocale();
  if (answer === undefined) return null;
  if (answer === null) return <p className="site-form-error">{m.run.failed}</p>;
  const shown = kinds.filter((kind) => answer.kinds[kind]?.length);
  return shown.map((kind) => (
    <div key={kind} className="site-run-kind">
      {kinds.length > 1 && <h3>{m.run.kinds[kind]}</h3>}
      <ul className="site-run-list">
        {answer.kinds[kind]!.map((model) => (
          <ModelRow
            key={model.id}
            model={model}
            answer={answer}
            computer={computer}
            measured={measured}
            groups={groups}
          />
        ))}
      </ul>
    </div>
  ));
}

/** A labelled choice of the form, drawn as the site's other selects. */
function Choice({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className="site-run-field">
      <span>{label}</span>
      <span className="site-request-select">
        <select
          className="hs-field-input"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          {children}
        </select>
        <ChevronDownGlyph size={14} />
      </span>
    </label>
  );
}

/** The form and its answer. A graphics card that measured speeds name sets
 *  the graphics memory to its own, and its speeds come before those of its
 *  memory. */
function Tool({ measured }: { measured: MeasuredSpeedsAnswer | null }) {
  const { locale, m } = useLocale();
  const words = m.run;
  const lang = LOCALES[locale].lang;
  const [graphics, setGraphics] = useState(`gb:${TYPICAL.graphicsGb}`);
  const [systemGb, setSystemGb] = useState(TYPICAL.systemGb);
  const cards = useMemo(() => {
    const named = new Map<string, Extract<MeasuredGraphics, { kind: 'card' }>>();
    for (const { graphics: group } of measured?.speeds ?? []) {
      if (group.kind === 'card') named.set(JSON.stringify(group), group);
    }
    return [...named.values()].sort((a, b) => a.name.localeCompare(b.name) || a.gb - b.gb);
  }, [measured]);
  const card = graphics.startsWith('card:') ? cards[Number(graphics.slice(5))] : undefined;
  const graphicsGb = card ? card.gb : Number(graphics.slice(3));
  const computer = { graphicsGb, systemGb };
  const groups = [...(card ? [card] : []), graphicsGroup(graphicsGb)];
  const { answer, busy } = useRecommended(computer, true);
  const gb = (value: number) => fill(words.form.gigabytes, value.toLocaleString(lang)).join('');
  return (
    <section className="site-wrap site-run">
      <form
        className="site-run-form site-glass"
        aria-label={words.form.label}
        onSubmit={(event) => event.preventDefault()}
      >
        <Choice label={words.form.graphics} value={graphics} onChange={setGraphics}>
          <option value="gb:0">{words.form.none}</option>
          <optgroup label={words.form.memory}>
            {GRAPHICS_GB.map((size) => (
              <option key={size} value={`gb:${size}`}>
                {gb(size)}
              </option>
            ))}
          </optgroup>
          {cards.length > 0 && (
            <optgroup label={words.form.cards}>
              {cards.map((named, index) => (
                <option key={`${named.name}:${named.gb}`} value={`card:${index}`}>
                  {fill(words.form.card, named.name, gb(named.gb)).join('')}
                </option>
              ))}
            </optgroup>
          )}
        </Choice>
        <Choice
          label={words.form.system}
          value={String(systemGb)}
          onChange={(value) => setSystemGb(Number(value))}
        >
          {SYSTEM_GB.map((size) => (
            <option key={size} value={size}>
              {gb(size)}
            </option>
          ))}
        </Choice>
      </form>
      <div className="site-run-answer" aria-live="polite" aria-busy={busy}>
        <Models
          answer={answer}
          kinds={Object.keys(words.kinds) as Kind[]}
          computer={computer}
          measured={measured}
          groups={groups}
        />
      </div>
    </section>
  );
}

/** The chat models of one usual computer, read once the section comes near. */
function Section({
  id,
  measured,
}: {
  id: keyof Messages['run']['sections'];
  measured: MeasuredSpeedsAnswer | null;
}) {
  const { m } = useLocale();
  const { title, body } = m.run.sections[id];
  const computer = SECTIONS[id];
  const ref = useRef<HTMLElement>(null);
  const { answer } = useRecommended(computer, useNear(ref));
  return (
    <section id={id} ref={ref} className="site-wrap site-run-text site-run-section">
      <h2 className="site-section-title">{title}</h2>
      <p>{body}</p>
      <Models
        answer={answer}
        kinds={['chat']}
        computer={computer}
        measured={measured}
        groups={[graphicsGroup(computer.graphicsGb)]}
      />
    </section>
  );
}

export function Run() {
  const { m } = useLocale();
  const words = m.run;
  const measured = useMeasured();
  return (
    <>
      <section className="site-wrap site-page-hero">
        <h1 className="site-h2">{words.h1}</h1>
        <p className="site-page-lead">{words.lead}</p>
      </section>
      <Tool measured={measured} />
      <section className="site-wrap site-run-text">
        <h2 className="site-section-title">{words.explain.title}</h2>
        {words.explain.body.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        <p>
          <a href="/docs/server/models/memory#plan">{words.explain.more}</a>
        </p>
      </section>
      {(Object.keys(SECTIONS) as (keyof typeof SECTIONS)[]).map((id) => (
        <Section key={id} id={id} measured={measured} />
      ))}
      <section className="site-wrap site-run-text">
        <h2 className="site-section-title">{words.speeds.title}</h2>
        {words.speeds.body.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        <p>
          <a href="/docs/app/settings/privacy#daily-reports">{words.speeds.more}</a>
        </p>
      </section>
    </>
  );
}
