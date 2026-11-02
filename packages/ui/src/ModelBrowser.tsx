import type { CSSProperties, ReactNode } from 'react';
import { MODEL_TASKS } from '@hearthscale/contract';
import {
  BrainGlyph,
  EyeGlyph,
  HammerGlyph,
  ChatGlyph,
  ImageGlyph,
  MusicGlyph,
  MicrophoneGlyph,
  VideoGlyph,
  RobotGlyph,
  CubeGlyph,
  TranslateGlyph,
  TableGlyph,
  DiagramGlyph,
  PackageGlyph,
  SearchGlyph,
  DocGlyph,
} from './shell-icons.js';
import { useFloatingTips } from './ShellMenu.js';

/** All declared model capabilities, each with its own accessible mark. @category Settings */
export function ModelCapabilities({
  capabilities,
  size = 13,
  labels = false,
}: {
  capabilities: { vision: boolean; tools: boolean; reasoning: boolean; tasks: string[] };
  size?: number;
  labels?: boolean;
}) {
  const tips = useFloatingTips();
  const marks = [
    {
      enabled: capabilities.vision,
      label: 'Vision',
      title: 'Sees images',
      icon: <EyeGlyph size={size} />,
    },
    {
      enabled: capabilities.tools,
      label: 'Tools',
      title: 'Calls tools',
      icon: <HammerGlyph size={size} />,
    },
    {
      enabled: capabilities.reasoning,
      label: 'Reasoning',
      title: 'Reasons before answering',
      icon: <BrainGlyph size={size} />,
    },
  ].filter((mark) => mark.enabled);
  for (const task of new Set(capabilities.tasks)) {
    const known = MODEL_TASKS[task];
    const title = known?.label ?? task.replaceAll('-', ' ');
    const Glyph = task.includes('3d')
      ? CubeGlyph
      : task.includes('video')
        ? VideoGlyph
        : task === 'translation'
          ? TranslateGlyph
          : task.includes('speech') ||
              task === 'voice-activity-detection' ||
              task === 'audio-text-to-text'
            ? MicrophoneGlyph
            : task === 'text-ranking' || task.includes('retrieval') || task.includes('similarity')
              ? SearchGlyph
              : task.includes('document') || task === 'summarization'
                ? DocGlyph
                : task === 'graph-ml' ||
                    task === 'any-to-any' ||
                    task.includes('feature-extraction')
                  ? DiagramGlyph
                  : task === 'image-text-to-text' ||
                      task === 'image-to-text' ||
                      task === 'visual-question-answering'
                    ? EyeGlyph
                    : known?.modality === 'audio'
                      ? MusicGlyph
                      : known?.modality === 'cv'
                        ? ImageGlyph
                        : known?.modality === 'tabular' || task.includes('table')
                          ? TableGlyph
                          : known?.modality === 'rl'
                            ? RobotGlyph
                            : known?.modality === 'nlp'
                              ? ChatGlyph
                              : PackageGlyph;
    if (Glyph === EyeGlyph && capabilities.vision) continue;
    marks.push({ enabled: true, label: title, title, icon: <Glyph size={size} /> });
  }
  return marks.length ? (
    <span className={`hs-model-capabilities${labels ? ' hs-model-capabilities-labeled' : ''}`}>
      {marks.map((mark) => {
        const { hover, tip } = tips(mark.title, mark.title);
        return (
          <span key={mark.title} className="hs-model-capability" aria-label={mark.title} {...hover}>
            {mark.icon}
            {labels && <span>{mark.label}</span>}
            {tip}
          </span>
        );
      })}
    </span>
  ) : null;
}

/** Two panes: a scrolling list of models and the detail of the picked one. @category Settings */
export function ModelBrowser({ list, detail }: { list: ReactNode; detail: ReactNode }) {
  return (
    <div className="hs-model-browser">
      <div className="hs-scroll hs-model-browser-list">{list}</div>
      <div className="hs-scroll hs-model-browser-detail">{detail}</div>
    </div>
  );
}

/** A square maker tile beside a model, sized by the row that holds it. @category Settings */
export function ModelTile({
  size,
  style,
  children,
}: {
  size: number;
  style?: CSSProperties | undefined;
  children: ReactNode;
}) {
  return (
    <span className="hs-model-tile" style={{ width: size, height: size, ...style }}>
      {children}
    </span>
  );
}

/** One model in the browser list: tile, name, status marks, summary and facts. @category Settings */
export function ModelBrowserRow({
  selected,
  onPick,
  tile,
  name,
  summary,
  facts,
  status,
}: {
  selected: boolean;
  onPick: () => void;
  tile: ReactNode;
  name: string;
  summary?: ReactNode;
  facts: ReactNode;
  status?: ReactNode;
}) {
  return (
    <button type="button" className="hs-model-browser-row" aria-pressed={selected} onClick={onPick}>
      {tile}
      <span className="hs-model-browser-label">
        <span className="hs-model-browser-line">
          <span className="hs-model-browser-name">{name}</span>
          {status}
        </span>
        {summary && <span className="hs-model-browser-summary">{summary}</span>}
        <span className="hs-model-browser-facts">{facts}</span>
      </span>
    </button>
  );
}

/** A model heading with facts and an action on the same row. @category Settings */
export function ModelHeader({
  tile,
  name,
  sub,
  action,
  stats,
}: {
  tile: ReactNode;
  name: string;
  sub: string;
  action?: ReactNode;
  stats?: ReactNode;
}) {
  return (
    <div className="hs-model-header">
      {tile}
      <span className="hs-model-browser-label">
        <span className="hs-model-header-name">{name}</span>
        <span className="hs-model-header-sub">{sub}</span>
      </span>
      {(stats || action) && (
        <div className="hs-model-header-toolbar">
          <div className="hs-model-stats">{stats}</div>
          {action}
        </div>
      )}
    </div>
  );
}

/** One figure in the detail pane's stat line. @category Settings */
export function ModelStat({ children }: { children: ReactNode }) {
  return <span className="hs-model-stat">{children}</span>;
}

/** Labeled metadata values and a separate row of model capabilities. @category Settings */
export function ModelDetails({
  facts,
  capabilities,
  secondary = [],
  variant = 'card',
}: {
  facts: { label: string; values: string[] }[];
  capabilities?: { vision: boolean; tools: boolean; reasoning: boolean; tasks: string[] };
  secondary?: { label: string; values: string[] }[];
  variant?: 'card' | 'compact';
}) {
  const row = (entries: typeof facts) => (
    <dl className="hs-model-details-row">
      {entries
        .filter((fact) => fact.values.length)
        .map((fact) => (
          <div className="hs-model-detail-fact" key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>
              {fact.values.map((value) => (
                <span className="hs-model-detail-chip" key={value}>
                  {value}
                </span>
              ))}
            </dd>
          </div>
        ))}
    </dl>
  );
  const hasCapabilities =
    capabilities &&
    (capabilities.vision ||
      capabilities.tools ||
      capabilities.reasoning ||
      capabilities.tasks.length > 0);
  return (
    <div className="hs-model-details" data-variant={variant}>
      {facts.some((fact) => fact.values.length > 0) && row(facts)}
      {hasCapabilities && (
        <dl className="hs-model-details-row">
          <div className="hs-model-detail-fact">
            <dt>Capabilities</dt>
            <dd>
              <ModelCapabilities capabilities={capabilities} size={14} labels />
            </dd>
          </div>
        </dl>
      )}
      {secondary.some((fact) => fact.values.length > 0) && row(secondary)}
    </div>
  );
}
