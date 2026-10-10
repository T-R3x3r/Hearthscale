/**
 * A tile's lane: the tile's own controls and nothing an app draws. With one
 * tab it is a plain breadcrumb, the app's name and the title, which shows
 * only where it differs from the name; from the second tab on it is the
 * strip. The plus follows, then Maximize (or
 * Restore), Split and the tile menu at the right end. A lane at the
 * workspace's top edge is the window's title row: its empty part drags the
 * window, and the top-right one leaves the system's caption buttons free.
 * Each control is a button the keyboard reaches and presses with Enter or
 * Space.
 */
import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import { DotsGlyph, MaximizeGlyph, PlusGlyph, RestoreGlyph, SplitGlyph } from '../shell-icons.js';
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

function LaneButton({
  control,
  shortcut,
  onPress,
  children,
}: {
  control: LaneControl;
  shortcut: (control: LaneControl) => string | undefined;
  onPress: (e: MouseEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  const { hover, tip } = useFloatingTips('bottom')(control, LABELS[control], shortcut(control));
  return (
    <span
      className={`hs-hovbox-ink hs-inkdim hs-panel-button hs-lane-button${control === 'plus' ? ' hs-lane-plus' : ''}`}
      data-control={control}
      role="button"
      tabIndex={0}
      aria-label={LABELS[control]}
      onClick={onPress}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.currentTarget.click();
      }}
      {...hover}
    >
      {children}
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
  /** The lane is the window's title row. */
  top: boolean;
  /** The lane ends under the system's caption buttons. */
  caption: boolean;
  /** Which of Maximize and Restore the lane offers, if either. */
  fill: 'maximize' | 'restore' | null;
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
  const plus = (
    <LaneButton control="plus" shortcut={shortcut} onPress={props.onPlus}>
      <PlusGlyph size={15} />
    </LaneButton>
  );
  const only = tabs.length === 1 ? tabs[0]! : null;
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
            onPointerDown={(e) => props.onPress(only.id, e)}
            onDoubleClick={() => props.onRenameStart(only.id)}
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
      {props.fill && (
        <LaneButton control={props.fill} shortcut={shortcut} onPress={props.onFill}>
          {props.fill === 'maximize' ? <MaximizeGlyph size={16} /> : <RestoreGlyph size={16} />}
        </LaneButton>
      )}
      <LaneButton control="split" shortcut={shortcut} onPress={props.onSplit}>
        <SplitGlyph size={16} />
      </LaneButton>
      <LaneButton control="menu" shortcut={shortcut} onPress={props.onMenu}>
        <DotsGlyph size={16} />
      </LaneButton>
    </div>
  );
}
