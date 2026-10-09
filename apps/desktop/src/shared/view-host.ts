/** The sandbox proxy one view loads in, on an origin of its app's own
 *  under the host of the app's views. */
export function viewProxyUrl(app: string, view: string): string {
  return `hs-view://proxy.${app}.view/sandbox.html?view=${encodeURIComponent(view)}`;
}

/** The page that clears the browser storage of an app's views, on their
 *  origin. */
export function viewForgetUrl(app: string): string {
  return `hs-view://${app}.view/forget.html`;
}
