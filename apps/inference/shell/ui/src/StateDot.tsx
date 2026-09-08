import { HearthPulse } from '@hearthscale/ui';
import type { CatalogModelState } from '@hearthscale/contract';

/** A model row's state at a glance: the pulse while it is starting, a lit
 *  dot while it is resident, a dim one otherwise. */
export function StateDot({ state }: { state: CatalogModelState }) {
  if (state === 'loading') return <HearthPulse state="thinking" size={10} />;
  return (
    <span
      style={{
        width: 7,
        height: 7,
        borderRadius: 4,
        display: 'inline-block',
        flex: 'none',
        background: state === 'resident' ? 'var(--ok)' : 'var(--dim)',
      }}
    />
  );
}
