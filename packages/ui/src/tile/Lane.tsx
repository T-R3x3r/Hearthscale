/**
 * A tile's lane: the tile's own controls and nothing an app draws. With one
 * tab it is a plain breadcrumb, the dot of a tab an agent drives, the
 * app's name and the title, which shows only where it differs from the
 * name, and its close mark under the pointer; a narrow lane cuts the
 * title at its end, then drops it, then cuts and drops the name. From the
 * second tab on it is the strip. The
 * plus always follows the last tab, shown while the pointer is over the
 * lane or the keyboard's focus is in it. At the right end a fan holds Maximize (or
 * Restore), Split and the tile menu, which sits in the fold's place; the
 * fan stays unfolded while the menu is open, and while the pointer it
 * unfolded for is on the plus. A lane at the workspace's top
 * edge is the window's title row: its empty part drags the window, and the
 * top-right one leaves the system's caption buttons free. Each control is
 * a button the keyboard reaches and presses with Enter or Space; the
 * breadcrumb takes the focus as a strip's tab on screen does, and Delete
 * closes its tab.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { Fan, type FanItem } from '../fan/Fan.js';
import { pressOnKey } from '../press.js';
import {
  CloseGlyph,
  DotsGlyph,
  MaximizeGlyph,
  PlusGlyph,
  RestoreGlyph,
  SplitGlyph,
} from '../shell-icons.js';
import { useFloatingTips } from '../ShellMenu.js';
import { fitCrumb, markCut, wordsWidth, type CrumbFit } from '../tabs/fit.js';
import { DrivenDot } from '../tabs/DrivenDot.js';
import { TabStrip } from '../tabs/TabStrip.js';
import { TitleField } from '../tabs/TitleField.js';
import type { LaneControl, TabDescriptor } from '../workspace/types.js';

const LABELS: Record<LaneControl, string> = {
  plus: 'New tab',
  maximize: 'Maximize',
  restore: 'Restore',
  split: 'Split',
  menu: 'More',
};

function LanePlus({
  ref,
  keys,
  onPress,
}: {
  ref: RefObject<HTMLSpanElement | null>;
  keys: string | undefined;
  onPress: () => void;
}) {
  const { hover, tip } = useFloatingTips('bottom')('plus', LABELS.plus, { chip: keys });
  return (
    <span
      ref={ref}
      className="hs-hovbox-ink hs-inkdim hs-panel-button hs-lane-button hs-lane-plus"
      data-control="plus"
      role="button"
      tabIndex={0}
      aria-label={LABELS.plus}
      onClick={onPress}
      onKeyDown={pressOnKey}
      {...hover}
    >
      <PlusGlyph size={15} />
      {tip}
    </span>
  );
}

export interface LaneProps {
  tabs: readonly { id: string; tab: TabDescriptor }[];
  active: string;
  /** The tabs that opened and closed with this layout: the strip widens
   *  and narrows them. */
  opened: readonly string[];
  closed: readonly string[];
  /** The lane's tile is the only one the workspace shows. */
  alone: boolean;
  /** The lane is the window's title row. */
  top: boolean;
  /** The lane ends under the system's caption buttons. */
  caption: boolean;
  /** Which of Maximize and Restore the lane offers, if either. */
  fill: 'maximize' | 'restore' | null;
  /** The tile's menu is open. */
  menuOpen: boolean;
  shortcut: (control: LaneControl) => string | undefined;
  dragged: string | null;
  onPress: (tab: string, e: PointerEvent<HTMLElement>) => void;
  /** Brings a tab forward from the keyboard. */
  onSelect: (tab: string) => void;
  onClose: (tab: string) => void;
  /** The tab whose title the lane edits in place, or null. */
  renaming: string | null;
  onRenameStart: (tab: string) => void;
  onRename: (tab: string, title: string | null) => void;
  onHover: (tab: string | null, left: number) => void;
  onPlus: () => void;
  onFill: () => void;
  onSplit: () => void;
  onMenu: (e: MouseEvent<HTMLElement>) => void;
}

export function Lane(props: LaneProps) {
  const { tabs, active, shortcut } = props;
  const plusRef = useRef<HTMLSpanElement | null>(null);
  const control = (
    id: LaneControl,
    icon: ReactNode,
    onPress: (e: MouseEvent<HTMLElement>) => void,
  ): FanItem => ({
    id,
    label: LABELS[id],
    icon,
    keys: shortcut(id),
    data: {
      'data-control': id,
      'data-open': id === 'menu' && props.menuOpen ? 'true' : undefined,
    },
    onPress,
  });
  const controls = [
    ...(props.fill
      ? [
          control(
            props.fill,
            props.fill === 'maximize' ? <MaximizeGlyph size={16} /> : <RestoreGlyph size={16} />,
            props.onFill,
          ),
        ]
      : []),
    control('split', <SplitGlyph size={16} />, props.onSplit),
    control('menu', <DotsGlyph size={16} />, props.onMenu),
  ];
  const only = tabs.length === 1 ? tabs[0]! : null;
  const closes = only !== null && !(props.alone && only.tab.blank);

  const lane = useRef<HTMLDivElement | null>(null);
  const [room, setRoom] = useState<number | null>(null);
  const [crumb, setCrumb] = useState<CrumbFit | null>(null);
  /** Finds the room the lane leaves its tabs beside the plus and the folded
   *  fan, the breadcrumb's shape in it, and the words the breadcrumb cuts.
   *  A title edited in place keeps the shape it had. */
  const refit = () => {
    const el = lane.current;
    if (!el) return;
    const laneStyle = getComputedStyle(el);
    const gap = parseFloat(laneStyle.columnGap) || 0;
    const fold = el.querySelector<HTMLElement>(':scope > .hs-fan > .hs-fan-item:last-child');
    const plusEl = el.querySelector<HTMLElement>(':scope > .hs-lane-plus');
    // The tabs, the plus, the spacer and the fan stand a gap apart.
    const next =
      el.clientWidth -
      parseFloat(laneStyle.paddingLeft) -
      parseFloat(laneStyle.paddingRight) -
      (fold?.offsetWidth ?? 0) -
      (plusEl?.offsetWidth ?? 0) -
      3 * gap;
    setRoom((was) => (was !== null && Math.abs(was - next) < 0.5 ? was : next));
    const box = el.querySelector<HTMLElement>(':scope > .hs-lane-crumb');
    if (!box || props.renaming !== null) return;
    const style = getComputedStyle(box);
    const inner = parseFloat(style.columnGap) || 0;
    const app = box.querySelector<HTMLElement>(':scope > .hs-lane-crumb-app')!;
    const title = box.querySelector<HTMLElement>(':scope > .hs-lane-crumb-title');
    const slash = box.querySelector<HTMLElement>(':scope > .hs-breadcrumb-separator');
    const dot = box.querySelector<HTMLElement>(':scope > .hs-tab-dot');
    const dotStyle = dot && getComputedStyle(dot);
    const bare =
      parseFloat(style.paddingLeft) +
      parseFloat(style.paddingRight) +
      box.querySelector<HTMLElement>(':scope > .hs-toolbar-mark')!.getBoundingClientRect().width +
      (dot && dotStyle
        ? inner +
          dot.getBoundingClientRect().width +
          parseFloat(dotStyle.marginLeft) +
          parseFloat(dotStyle.marginRight)
        : 0);
    const head =
      bare +
      inner +
      wordsWidth(app) +
      (slash ? inner + slash.getBoundingClientRect().width + inner : 0);
    const shape = fitCrumb({
      room: next,
      whole: title ? head + wordsWidth(title) : head,
      head,
      bare,
      cut: el.querySelector<HTMLElement>(':scope > .hs-lane-probe')!.offsetWidth,
    });
    setCrumb(shape);
    markCut([app, ...(title ? [title] : [])]);
  };
  const latestRefit = useRef(refit);
  latestRefit.current = refit;
  useLayoutEffect(refit);
  // The lane's width sets the shape; the breadcrumb's own width, which the
  // unfolded fan narrows, sets which words are cut.
  const lone = only !== null;
  useEffect(() => {
    const el = lane.current;
    if (!el) return;
    const sizes = new ResizeObserver(() => latestRefit.current());
    sizes.observe(el);
    const box = el.querySelector(':scope > .hs-lane-crumb');
    if (box) sizes.observe(box);
    void document.fonts.ready.then(() => latestRefit.current());
    return () => sizes.disconnect();
  }, [lone]);

  return (
    <div
      ref={lane}
      className="hs-lane"
      data-row={props.top ? 'top' : 'low'}
      data-caption={props.caption ? 'true' : undefined}
    >
      {only ? (
        <>
          <span className="hs-lane-probe" aria-hidden="true" />
          <div
            className="hs-lane-crumb"
            data-tab={only.id}
            data-fit={crumb ?? 'full'}
            tabIndex={0}
            onPointerDown={(e) => props.onPress(only.id, e)}
            onDoubleClick={() => props.onRenameStart(only.id)}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget || e.key !== 'Delete' || !closes) return;
              e.preventDefault();
              props.onClose(only.id);
            }}
          >
            <span className="hs-toolbar-mark">{only.tab.mark(18)}</span>
            {only.tab.driven && <DrivenDot />}
            <span className="hs-toolbar-label hs-lane-crumb-app">{only.tab.app}</span>
            {props.renaming === only.id ? (
              <>
                <span className="hs-breadcrumb-separator">/</span>
                <TitleField
                  initial={only.tab.title}
                  onDone={(title) =>
                    props.onRename(only.id, title === only.tab.title ? null : title)
                  }
                />
              </>
            ) : (
              only.tab.title !== only.tab.app && (
                <>
                  <span className="hs-breadcrumb-separator">/</span>
                  <span className="hs-session-title hs-lane-crumb-title">{only.tab.title}</span>
                </>
              )
            )}
            {closes && (
              <span
                className="hs-hovbox-ink hs-tab-close"
                role="button"
                aria-label={`Close ${only.tab.label ?? only.tab.title}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  props.onClose(only.id);
                }}
              >
                <CloseGlyph size={9} />
              </span>
            )}
          </div>
        </>
      ) : (
        <TabStrip
          tabs={tabs}
          active={active}
          opened={props.opened}
          closed={props.closed}
          room={room}
          dragged={props.dragged}
          onPress={props.onPress}
          onSelect={props.onSelect}
          onClose={props.onClose}
          renaming={props.renaming}
          onRenameStart={props.onRenameStart}
          onRename={props.onRename}
          onHover={props.onHover}
        />
      )}
      <LanePlus ref={plusRef} keys={shortcut('plus')} onPress={props.onPlus} />
      <span className="hs-flex-spacer" />
      <Fan
        axis="row"
        label="Tile"
        className="hs-lane-fan"
        itemClass="hs-hovbox-ink hs-inkdim hs-panel-button hs-lane-button"
        tips="bottom"
        items={controls}
        held={props.menuOpen}
        bridge={plusRef}
      />
    </div>
  );
}
