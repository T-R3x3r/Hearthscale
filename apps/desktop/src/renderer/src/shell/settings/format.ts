/** Bytes as the settings pages show them. */
export const formatBytes = (n: number) =>
  n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`;

/** The unit a model download is measured in. */
export const formatGigabytes = (n: number) => `${(n / 1e9).toFixed(1)} GB`;
