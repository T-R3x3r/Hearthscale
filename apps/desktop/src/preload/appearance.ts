/**
 * The appearance a guest page of the shell wears, as the shell sends it on
 * the given channel: the scheme on the document and the page's root, the
 * worn theme and colourway as their layers, the font set's faces, the
 * glass, the chat size and the zoom. `heard` learns of each one.
 */
import { ipcRenderer, webFrame } from 'electron';
import type { RealmAppearance } from '@hearthscale/contract';

export function wearAppearance(
  channel: string,
  rootSelector: string,
  heard?: (appearance: RealmAppearance) => void,
): void {
  let appearance: RealmAppearance | null = null;
  let sheet: HTMLStyleElement | null = null;
  let preferences: CSSStyleDeclaration | null = null;
  const apply = () => {
    const root = document.querySelector<HTMLElement>(rootSelector);
    if (!appearance || !root) return;
    document.documentElement.dataset.theme = appearance.scheme;
    document.documentElement.style.colorScheme = appearance.scheme;
    root.dataset.theme = appearance.scheme;
    if (!sheet) {
      sheet = document.createElement('style');
      document.head.append(sheet);
    }
    sheet.textContent = `@layer hs.theme { ${appearance.theme} } @layer hs.colourway { ${appearance.colourway} } ${appearance.fontFaces}`;
    if (!preferences) {
      const preferenceSheet = document.createElement('style');
      preferenceSheet.textContent = `${rootSelector} {}`;
      document.head.append(preferenceSheet);
      preferences = (preferenceSheet.sheet!.cssRules[0] as CSSStyleRule).style;
    }
    preferences.setProperty('--gs', String(appearance.glass));
    preferences.setProperty('--chat-size', `${appearance.chatSize}px`);
    if (appearance.fontApp) preferences.setProperty('--font-app', appearance.fontApp);
    else preferences.removeProperty('--font-app');
    if (appearance.fontMono) preferences.setProperty('--font-mono', appearance.fontMono);
    else preferences.removeProperty('--font-mono');
    webFrame.setZoomFactor(appearance.zoom);
  };
  document.addEventListener('DOMContentLoaded', apply, { once: true });
  ipcRenderer.on(channel, (_event, next: RealmAppearance) => {
    appearance = next;
    apply();
    heard?.(next);
  });
}
