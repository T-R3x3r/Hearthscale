import { modelFit, type FitComputer, type MemoryPlan } from '@hearthscale/contract';
import { ServerGlyph } from './shell-icons.js';
import { useFloatingTips } from './ShellMenu.js';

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

/** Where a model fits on a computer, by the memory rule the api ranks
 *  recommended models by, with the figures it weighs as its tip.
 *  @category Models */
export function ModelFit({
  bytes,
  projectorBytes,
  role,
  computer,
  acceleratorRequired = false,
  variant = 'badge',
  note,
}: {
  bytes: number;
  projectorBytes: number;
  role: string;
  computer: FitComputer;
  acceleratorRequired?: boolean;
  variant?: 'badge' | 'icon';
  note?: string;
}) {
  const tips = useFloatingTips();
  const fit = modelFit(computer, { bytes, projectorBytes }, role);
  const known = bytes > 0 && computer.systemMib > 0;
  const fits = acceleratorRequired && fit.kind === 'processor' ? 'none' : fit.kind;
  const kind = known
    ? { whole: 'full', part: 'partial', processor: 'unknown', none: 'unlikely' }[fits]
    : 'unknown';
  const label = known
    ? {
        whole: 'Full GPU offload possible',
        part: 'Partial GPU offload possible',
        processor: 'CPU execution possible',
        none: 'Likely too large for this device',
      }[fits]
    : 'Memory estimate unavailable';
  const size = (mib: number) => `${(mib / 1024).toFixed(1)} GB`;
  const memory = computer.sharedMemory
    ? `Shared memory: ${size(computer.systemMib)} (${size(fit.systemMib)} budget).`
    : `${computer.graphicsMib ? `Graphics card: ${size(computer.graphicsMib)} (${size(fit.graphicsMib)} budget).` : 'No graphics card reported.'} System memory: ${size(computer.systemMib)} (${size(fit.systemMib)} budget).`;
  const description = `${size(fit.filesMib)} of model assets, including companion weights; ${size(fit.workingMib)} estimated working memory. ${memory} ${note ? `${note} ` : ''}Estimates reserve memory for the display and OS. Context length, image resolution, runtime and other running models can change the result. Partial offload requires CPU offloading to be enabled.`;
  const { hover, tip } = tips('fit', label, variant === 'badge' ? { sub: description } : undefined);
  return (
    <span
      className="hs-model-fit"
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
    </span>
  );
}
