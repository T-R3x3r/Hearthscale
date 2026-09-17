export interface StatusDotProps {
  size?: number;
  /** The accent when on, the dim ink when off. */
  on?: boolean;
  /** Adds the soft accent halo used on "online" rows. */
  ring?: boolean;
}

/** The status dot, with its soft ring on "online" rows. @category Icons */
export function StatusDot({ size = 8, on = true, ring = false }: StatusDotProps) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: 'var(--r-round)',
        background: on ? 'var(--accent-grad)' : 'var(--dim)',
        boxShadow: on && ring ? '0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent)' : undefined,
      }}
    />
  );
}
