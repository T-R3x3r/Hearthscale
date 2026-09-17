import { renderToString } from 'react-dom/server';
import { Site } from './App.tsx';

/** The page as HTML, for the build to write into `index.html`. */
export function render(): string {
  return renderToString(<Site />);
}
