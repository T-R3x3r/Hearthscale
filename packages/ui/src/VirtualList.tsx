import { useImperativeHandle, useRef, type Key, type ReactNode, type Ref } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';

export interface VirtualListHandle {
  /** Scrolls the row into sight: to the top, the middle or the bottom of
   *  the list, or by the least scroll that shows it. */
  scrollToIndex(index: number, align?: 'start' | 'center' | 'end' | 'auto'): void;
}

export interface VirtualListProps {
  /** How many rows the list holds. */
  count: number;
  /** A row's height in pixels until it is drawn and measured. */
  estimate: number;
  /** The row at a place in the list. */
  row: (index: number) => ReactNode;
  /** What names the row at a place, so a row keeps its state where rows
   *  come and go before it. By default its place. */
  rowKey?: (index: number) => Key;
  /** The scroller's own classes: its height, its padding. */
  className?: string;
  ref?: Ref<VirtualListHandle>;
}

/**
 * A scrolling list of any length that draws only the rows in sight and a
 * few beyond, each as tall as it draws: a mailbox, a log, a library. Its
 * height is what its container or its class gives it.
 * @category Layout
 */
export function VirtualList({ count, estimate, row, rowKey, className, ref }: VirtualListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const list = useVirtualizer({
    count,
    getScrollElement: () => scroller.current,
    estimateSize: () => estimate,
    overscan: 6,
    ...(rowKey && { getItemKey: rowKey }),
  });
  useImperativeHandle(
    ref,
    () => ({ scrollToIndex: (index, align = 'auto') => list.scrollToIndex(index, { align }) }),
    [list],
  );
  return (
    <div ref={scroller} className={className ? `hs-virtual-list ${className}` : 'hs-virtual-list'}>
      <div className="hs-virtual-list-rows" style={{ height: list.getTotalSize() }}>
        {list.getVirtualItems().map((item) => (
          <div
            key={item.key}
            ref={list.measureElement}
            data-index={item.index}
            className="hs-virtual-list-row"
            style={{ transform: `translateY(${item.start}px)` }}
          >
            {row(item.index)}
          </div>
        ))}
      </div>
    </div>
  );
}
