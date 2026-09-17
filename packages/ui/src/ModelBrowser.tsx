import type { CSSProperties, ReactNode } from 'react';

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

/** The detail pane's heading: a large tile, the name, its repository and one action. @category Settings */
export function ModelHeader({
  tile,
  name,
  sub,
  action,
}: {
  tile: ReactNode;
  name: string;
  sub: string;
  action?: ReactNode;
}) {
  return (
    <div className="hs-model-header">
      {tile}
      <span className="hs-model-browser-label">
        <span className="hs-model-header-name">{name}</span>
        <span className="hs-model-header-sub">{sub}</span>
      </span>
      {action}
    </div>
  );
}

/** One figure in the detail pane's stat line. @category Settings */
export function ModelStat({ children }: { children: ReactNode }) {
  return <span className="hs-model-stat">{children}</span>;
}
