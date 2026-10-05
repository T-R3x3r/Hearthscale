/** The sandbox proxy one view loads in, on an origin of its app's own. */
export function viewProxyUrl(app: string, view: string): string {
  return `hs-view://${app}/sandbox.html?view=${encodeURIComponent(view)}`;
}
