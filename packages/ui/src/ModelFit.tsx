import type { MemoryPlan } from '@hearthscale/contract';
import { ServerGlyph } from './shell-icons.js';
import { Tip, useFloatingTips } from './ShellMenu.js';

/** What loading a model takes, as the Server plans it: the memory its
 *  process holds once loaded, with the plan in words as its tip. A plan
 *  that cannot start now reads as one that does not fit. The Server's
 *  dashboard and the model picker show the same plan; `short` shows the
 *  figure alone, for a row with little room. @category Models */
export function ModelMemory({ plan, short = false }: { plan: MemoryPlan; short?: boolean }) {
  const tips = useFloatingTips();
  const label = `${plan.takes} in memory`;
  const { hover, tip } = tips('memory', plan.words);
  return (
    <span
      className="hs-model-fit"
      data-fit={plan.ready ? 'unknown' : 'unlikely'}
      data-variant="icon"
      role="img"
      aria-label={`${label}. ${plan.words}`}
      {...hover}
    >
      {tip}
      <ServerGlyph size={13} />
      {short ? plan.takes : label}
    </span>
  );
}

/** A download-size estimate with its hardware assumptions. @category Models */
export function ModelFit({
  bytes,
  memoryMib,
  devices,
  acceleratorRequired = false,
  variant = 'badge',
  note,
}: {
  bytes: number;
  memoryMib: number;
  devices: { name: string; totalMib: number }[];
  acceleratorRequired?: boolean;
  variant?: 'badge' | 'icon';
  note?: string;
}) {
  const tips = useFloatingTips();
  const gpu = devices.reduce<(typeof devices)[number] | undefined>(
    (best, device) => (!best || device.totalMib > best.totalMib ? device : best),
    undefined,
  );
  const weights = bytes / 1024 ** 2;
  const overhead = Math.max(1536, weights * 0.15);
  const gpuBudget = Math.max(0, (gpu?.totalMib ?? 0) - 1536);
  const ramBudget = Math.max(0, memoryMib - 4096);
  const full = weights + overhead <= gpuBudget;
  const partial = !!gpu && weights + overhead <= ramBudget && gpuBudget >= 2048;
  const cpu = !gpu && !acceleratorRequired && weights + overhead <= ramBudget;
  const known = bytes > 0 && memoryMib > 0;
  const kind = !known || cpu ? 'unknown' : full ? 'full' : partial ? 'partial' : 'unlikely';
  const label = !known
    ? 'Memory estimate unavailable'
    : full
      ? 'Full GPU offload possible'
      : partial
        ? 'Partial GPU offload possible'
        : cpu
          ? 'CPU execution possible'
          : 'Likely does not fit';
  const size = (mib: number) => `${(mib / 1024).toFixed(1)} GB`;
  const description = `${size(weights)} of model assets, including companion weights; ${size(overhead)} estimated working memory. ${gpu ? `${gpu.name}: ${size(gpu.totalMib)} VRAM (${size(gpuBudget)} budget).` : 'No GPU reported by the selected runtime.'} System RAM: ${size(memoryMib)} (${size(ramBudget)} budget). ${note ? `${note} ` : ''}Estimates reserve memory for the display and OS. Context length, image resolution, runtime, shared memory and other running models can change the result. Partial offload requires CPU offloading to be enabled.`;
  const { hover, tip } = tips('fit', variant === 'icon' ? label : undefined);
  return (
    <span
      className={`hs-model-fit${variant === 'badge' ? ' hs-tipwrap' : ''}`}
      data-fit={kind}
      data-variant={variant}
      tabIndex={variant === 'badge' ? 0 : undefined}
      role={variant === 'icon' ? 'img' : undefined}
      aria-label={variant === 'badge' ? `${label}. ${description}` : label}
      {...hover}
    >
      {tip}
      <ServerGlyph size={13} />
      {variant === 'badge' && label}
      {variant === 'badge' && <Tip title={label} sub={description} />}
    </span>
  );
}
