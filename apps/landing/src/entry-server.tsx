import { renderToString } from 'react-dom/server';
import { Site, type Page } from './App.tsx';

/** A page as HTML, for the build to write into its file. */
export function render(page: Page): string {
  return renderToString(<Site page={page} />);
}
