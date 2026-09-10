import { useState } from 'react';
import { MDivider, MenuSurface, MItem } from '@hearthscale/ui';

const stage: React.CSSProperties = {
  position: 'relative',
  width: 300,
  height: 170,
  borderRadius: 12,
  overflow: 'hidden',
  background:
    'radial-gradient(220px 160px at 20% 10%, rgba(94,150,196,.2), transparent 70%), var(--win)',
  border: '1px solid var(--winb)',
};

/** The hairline separating menu groups. */
export function BetweenGroups() {
  const [element, setElement] = useState<HTMLSpanElement | null>(null);
  return (
    <div className="hs-shell" style={stage}>
      <span ref={setElement} style={{ position: 'absolute', left: 18, right: 18, top: 10 }} />
      {element && (
        <MenuSurface
          anchor={{ key: 'demo', element, closing: false }}
          minWidth={170}
          onDismiss={() => {}}
        >
          <MItem label="Rename" />
          <MItem label="Pin" />
          <MDivider />
          <MItem label="Delete" danger />
        </MenuSurface>
      )}
    </div>
  );
}
