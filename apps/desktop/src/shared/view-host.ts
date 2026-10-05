/** The page every view-host guest loads, and the partition it runs on. */
export const VIEW_HOST_URL = 'hs-view-host://host/host.html';
export const VIEW_HOST_PARTITION = 'hs-view-host';

/** The sandbox proxy one view loads in, on an origin of its app's own. */
export function viewProxyUrl(app: string, view: string): string {
  return `hs-view://${app}/sandbox.html?view=${encodeURIComponent(view)}`;
}
