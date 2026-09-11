import type { CSSProperties, ReactNode } from 'react';

export function ModelBrowser({ list, detail }: { list: ReactNode; detail: ReactNode }) {
  return (
    <div className="hs-model-browser">
      <div className="hs-scroll hs-model-browser-list">{list}</div>
      <div className="hs-scroll hs-model-browser-detail">{detail}</div>
    </div>
  );
}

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

export function ModelStat({ children }: { children: ReactNode }) {
  return <span className="hs-model-stat">{children}</span>;
}
