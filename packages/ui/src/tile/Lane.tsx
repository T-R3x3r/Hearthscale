/**
 * A tile's lane: the tile's own controls and nothing an app draws. With one
 * tab it is a plain breadcrumb, the app's name and the title, which shows
 * only where it differs from the name, and the close mark of a tab on
 * screen; from the second tab on it is the strip. The plus follows, shown
 * while the pointer is over the lane or the keyboard's focus is in it. At
 * the right end a fan holds Maximize (or Restore), Split and the tile
 * menu, which sits in the fold's place; the fan stays unfolded while the
 * menu is open. A lane at the workspace's top edge is the window's title
 * row: its empty part drags the window, and the top-right one leaves the
 * system's caption buttons free. Each control is a button the keyboard
 * reaches and presses with Enter or Space; the breadcrumb takes the focus
 * as a strip's tab on screen does, and Delete closes its tab.
 */
import type { MouseEvent, PointerEvent, ReactNode } from 'react';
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

function LanePlus({ keys, onPress }: { keys: string | undefined; onPress: () => void }) {
  const { hover, tip } = useFloatingTips('bottom')('plus', LABELS.plus, keys);
  return (
    <span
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
  const plus = <LanePlus keys={shortcut('plus')} onPress={props.onPlus} />;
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
  return (
    <div
      className="hs-lane"
      data-row={props.top ? 'top' : 'low'}
      data-caption={props.caption ? 'true' : undefined}
    >
      {only ? (
        <>
          <div
            className="hs-lane-crumb"
            data-tab={only.id}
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
          {plus}
          <span className="hs-flex-spacer" />
        </>
      ) : (
        <TabStrip
          tabs={tabs}
          active={active}
          opened={props.opened}
          closed={props.closed}
          plus={plus}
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
      <Fan
        axis="row"
        label="Tile"
        className="hs-lane-fan"
        itemClass="hs-hovbox-ink hs-inkdim hs-panel-button hs-lane-button"
        tips="bottom"
        items={controls}
        held={props.menuOpen}
      />
    </div>
  );
}
