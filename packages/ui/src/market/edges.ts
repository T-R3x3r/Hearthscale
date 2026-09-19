import { useEffect, useState, type RefObject } from 'react';

/** Whether a strip stands at its start and at its end, read on every
 *  scroll and whenever the strip or one of its children changes size. */
export function useEdges(strip: RefObject<HTMLElement | null>, key: unknown) {
  const [edges, setEdges] = useState({ start: true, end: true });
  useEffect(() => {
    const element = strip.current!;
    const read = () =>
      setEdges({
        start: element.scrollLeft < 2,
        end: element.scrollLeft + element.clientWidth > element.scrollWidth - 2,
      });
    read();
    element.addEventListener('scroll', read, { passive: true });
    const sizes = new ResizeObserver(read);
    sizes.observe(element);
    for (const child of element.children) sizes.observe(child);
    return () => {
      element.removeEventListener('scroll', read);
      sizes.disconnect();
    };
  }, [strip, key]);
  return edges;
}
