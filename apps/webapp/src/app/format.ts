/** Shared presentation helpers for device metadata. */

/** Whole decimal gigabytes, the way the catalog and macOS report memory. */
export function formatMemory(bytes: number): string {
  return `${Math.round(bytes / 1_000_000_000)} GB`;
}

/** "just now" · "5 min ago" · "3 h ago" · "2 d ago" */
export function timeAgo(iso: string): string {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86_400)} d ago`;
}
